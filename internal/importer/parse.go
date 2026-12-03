// Package importer turns the public Jeopardy clue dataset into clue documents
// and resolves each clue's Wikipedia article.
package importer

import (
	"bufio"
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"html"
	"io"
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"github.com/Gjones747/clueless/internal/clues"
)

// Row is one line of the dataset TSV.
type Row struct {
	Round            int
	ClueValue        int
	DailyDoubleValue int
	Category         string
	Comments         string
	Text             string
	Response         string
	AirDate          string
	Notes            string
}

// Skip reasons, reported in the import stats.
const (
	SkipBadRow    = "bad_row"
	SkipEmpty     = "empty"
	SkipMedia     = "media"
	SkipOneOf     = "one_of"
	SkipSpoken    = "spoken"
	SkipDuplicate = "duplicate"
)

var header = []string{"round", "clue_value", "daily_double_value", "category", "comments", "answer", "question", "air_date", "notes"}

var airDateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// ReadTSV streams dataset rows to fn. Malformed lines are reported as SkipBadRow.
func ReadTSV(r io.Reader, fn func(Row), skip func(reason string)) error {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	first := true
	for sc.Scan() {
		line := strings.TrimRight(sc.Text(), "\r")
		if first {
			first = false
			if !strings.EqualFold(line, strings.Join(header, "\t")) {
				return fmt.Errorf("unexpected TSV header: %q", line)
			}
			continue
		}
		if line == "" {
			continue
		}
		f := strings.Split(line, "\t")
		if len(f) != len(header) {
			skip(SkipBadRow)
			continue
		}
		round, err1 := strconv.Atoi(f[0])
		value, err2 := strconv.Atoi(f[1])
		dd, err3 := strconv.Atoi(f[2])
		if err1 != nil || err2 != nil || err3 != nil || round < 1 || round > 3 || !airDateRe.MatchString(f[7]) {
			skip(SkipBadRow)
			continue
		}
		fn(Row{
			Round: round, ClueValue: value, DailyDoubleValue: dd,
			Category: f[3], Comments: f[4], Text: f[5], Response: f[6], AirDate: f[7], Notes: f[8],
		})
	}
	return sc.Err()
}

var (
	escapeReplacer = strings.NewReplacer(`\"`, `"`, `\'`, `'`, `\/`, `/`, `\\`, `\`)
	spaceRe        = regexp.MustCompile(`\s+`)
)

// Clean unescapes the dataset's backslash and HTML escapes and collapses whitespace.
func Clean(s string) string {
	s = html.UnescapeString(escapeReplacer.Replace(s))
	return strings.TrimSpace(spaceRe.ReplaceAllString(s, " "))
}

var (
	leadingDirectionRe = regexp.MustCompile(`^[(\[]([^)\]]*)[)\]]`)
	bracketRe          = regexp.MustCompile(`\[[^\]]*\]`)
)

// NeedsMedia reports clues presented on video or with audio, which make no sense as text.
func NeedsMedia(text string) bool {
	// "(Sarah of the Clue Crew reports from Aswan.)" style stage directions; short
	// leads like "(Napoleon)" or "(8 letters)" are part of the clue.
	if m := leadingDirectionRe.FindStringSubmatch(text); m != nil && len(strings.Fields(m[1])) >= 4 {
		return true
	}
	for _, b := range bracketRe.FindAllString(text, -1) {
		if strings.Contains(strings.ToLower(b), "play") {
			return true
		}
	}
	lower := strings.ToLower(text)
	return strings.Contains(lower, "the following:") || strings.Contains(lower, "clue crew")
}

var spokenWordRe = regexp.MustCompile(`(?i)\bspell(ing)?( of)?[:,]?\s*(\.{3,}|…)["']*$`)

// NeedsSpokenWord reports spelling clues like "Make yourself useful & spell...",
// where the host said the word aloud and the text alone can't be answered.
func NeedsSpokenWord(text string) bool {
	return spokenWordRe.MatchString(text)
}

// Transform converts a row to a clue, or returns a skip reason. Clues dropped by a
// content filter (media, spoken, one_of) still carry their ID so stored copies can be deleted.
func Transform(r Row, source string) (clues.Clue, string) {
	text := Clean(r.Text)
	rawResponse := Clean(r.Response)
	category := Clean(r.Category)
	if text == "" || rawResponse == "" || category == "" || text == "=" {
		return clues.Clue{}, SkipEmpty
	}
	id := ClueID(text, rawResponse)
	if NeedsMedia(text) {
		return clues.Clue{ID: id}, SkipMedia
	}
	if NeedsSpokenWord(text) {
		return clues.Clue{ID: id}, SkipSpoken
	}
	if strings.HasPrefix(strings.ToLower(rawResponse), "(1 of)") {
		return clues.Clue{ID: id}, SkipOneOf
	}
	correct, alternates := ParseResponse(rawResponse)
	if correct == "" {
		return clues.Clue{}, SkipEmpty
	}

	c := clues.Clue{
		ID:              id,
		Category:        category,
		CategoryComment: Clean(r.Comments),
		Text:            text,
		IsDailyDouble:   r.DailyDoubleValue > 0,
		AirDate:         r.AirDate,
		Notes:           Clean(r.Notes),
		Answer:          clues.Answer{CorrectResponse: correct, Alternates: alternates},
		WikiStatus:      clues.WikiPending,
		Source:          source,
	}
	switch r.Round {
	case 1:
		c.Round, c.Value = clues.RoundJeopardy, r.ClueValue
	case 2:
		c.Round, c.Value = clues.RoundDouble, r.ClueValue
	default:
		c.Round, c.Value = clues.RoundFinal, clues.FinalValue
	}
	if c.Value <= 0 {
		return clues.Clue{}, SkipBadRow
	}
	return c, ""
}

// ClueID hashes the clue's text and response, so the same clue aired twice gets one ID.
func ClueID(text, response string) string {
	sum := sha1.Sum([]byte(dedupeKey(text) + "\x00" + dedupeKey(response)))
	return hex.EncodeToString(sum[:12])
}

func dedupeKey(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

var (
	acceptRe  = regexp.MustCompile(`(?i)\b(also\s+)?accept(ed|able)?\b:?`)
	orRe      = regexp.MustCompile(`(?i)\s+or\s+|\s*,\s*`)
	parenRe   = regexp.MustCompile(`\s*\(([^()]*)\)\s*`)
	digitRe   = regexp.MustCompile(`\d`)
	acronymRe = regexp.MustCompile(`^(the )?[A-Z][A-Z.&]+s?$`)
)

// ParseResponse splits a J! Archive response into the canonical answer and accepted
// alternates, e.g. "(Andrew) Jackson" -> "Andrew Jackson", ["Jackson"].
func ParseResponse(raw string) (string, []string) {
	s := raw
	var alts []string

	// Trailing note (other notes are dropped): "a marionette (or a puppet)", "Eggo (Eggos accepted)", "motorhomes (RVs)".
	if strings.HasSuffix(s, ")") {
		if open := strings.LastIndex(s, "("); open > 0 && !strings.Contains(s[open:len(s)-1], ")") {
			base := strings.TrimSpace(s[:open])
			inner := strings.TrimSpace(s[open+1 : len(s)-1])
			lowerInner := strings.ToLower(inner)
			switch {
			case strings.HasPrefix(lowerInner, "or "):
				alts = append(alts, splitList(inner[3:])...)
			case acceptRe.MatchString(inner):
				alts = append(alts, splitList(acceptRe.ReplaceAllString(inner, ""))...)
			case acronymRe.MatchString(inner):
				alts = append(alts, inner)
			}
			s = base
		}
	}

	// Optional words: "(Andrew) Jackson", "the Hubble (Space) Telescope".
	correct := s
	if strings.Contains(s, "(") {
		correct = Clean(strings.NewReplacer("(", "", ")", "").Replace(s))
		short := Clean(parenRe.ReplaceAllString(s, " "))
		alts = append(alts, short)
	}

	// "Marlon Brando or Dustin Hoffman"; quoted titles keep their "or".
	if !strings.Contains(correct, `"`) && strings.Contains(strings.ToLower(correct), " or ") {
		alts = append(alts, splitList(correct)...)
	}

	// One slashed word: "an ant/aunt" -> "an ant", "an aunt".
	if !strings.Contains(correct, `"`) {
		alts = append(alts, slashVariants(correct)...)
	}

	return correct, dedupeAlternates(correct, alts)
}

func splitList(s string) []string {
	var out []string
	for _, p := range orRe.Split(s, -1) {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func slashVariants(s string) []string {
	words := strings.Fields(s)
	idx := -1
	for i, w := range words {
		if strings.Contains(w, "/") {
			if idx >= 0 || digitRe.MatchString(w) {
				return nil
			}
			idx = i
		}
	}
	if idx < 0 {
		return nil
	}
	var out []string
	for _, choice := range strings.Split(words[idx], "/") {
		if choice == "" {
			return nil
		}
		v := append(append(append([]string{}, words[:idx]...), choice), words[idx+1:]...)
		out = append(out, strings.Join(v, " "))
	}
	return out
}

func dedupeAlternates(correct string, alts []string) []string {
	seen := map[string]bool{strings.ToLower(correct): true}
	out := []string{}
	for _, a := range alts {
		a = Clean(strings.Trim(a, " ,;"))
		k := strings.ToLower(a)
		if a == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, a)
	}
	return out
}
