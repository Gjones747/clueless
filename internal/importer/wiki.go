package importer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Gjones747/clueless/internal/clues"
)

// UserAgent identifies the importer to Wikipedia, as its API policy asks.
const UserAgent = "clueless-importer/1.0 (https://github.com/Gjones747/clueless)"

// WikiClient looks up article summaries on Wikipedia's REST API, rate limited.
type WikiClient struct {
	HTTP    *http.Client
	BaseURL string
	tick    <-chan time.Time
}

func NewWikiClient(perSecond float64) *WikiClient {
	return &WikiClient{
		HTTP:    &http.Client{Timeout: 20 * time.Second},
		BaseURL: "https://en.wikipedia.org/api/rest_v1/page/summary/",
		tick:    time.Tick(time.Duration(float64(time.Second) / perSecond)),
	}
}

type summaryResponse struct {
	Type        string `json:"type"`
	Title       string `json:"title"`
	Extract     string `json:"extract"`
	ContentURLs struct {
		Desktop struct {
			Page string `json:"page"`
		} `json:"desktop"`
	} `json:"content_urls"`
}

// Resolve tries each candidate title in order and returns the first standard
// article, or nil if none match confidently (missing, disambiguation, empty).
func (w *WikiClient) Resolve(ctx context.Context, candidates []string) (*clues.Wiki, error) {
	for _, title := range candidates {
		wiki, err := w.summary(ctx, title)
		if err != nil {
			return nil, err
		}
		if wiki != nil {
			return wiki, nil
		}
	}
	return nil, nil
}

func (w *WikiClient) summary(ctx context.Context, title string) (*clues.Wiki, error) {
	endpoint := w.BaseURL + url.PathEscape(strings.ReplaceAll(title, " ", "_"))
	backoff := 2 * time.Second
	for attempt := 0; ; attempt++ {
		if w.tick != nil {
			select {
			case <-w.tick:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", UserAgent)
		req.Header.Set("Accept", "application/json")

		resp, err := w.HTTP.Do(req)
		var status int
		var body []byte
		if err == nil {
			status = resp.StatusCode
			body, err = io.ReadAll(io.LimitReader(resp.Body, 1<<20))
			resp.Body.Close()
		}
		if err == nil && status != http.StatusTooManyRequests && status < 500 {
			if status == http.StatusNotFound || status == http.StatusBadRequest {
				return nil, nil
			}
			if status != http.StatusOK {
				return nil, fmt.Errorf("wikipedia %q: HTTP %d", title, status)
			}
			return parseSummary(body)
		}
		if errors.Is(err, context.Canceled) || attempt == 5 {
			if err == nil {
				err = fmt.Errorf("HTTP %d", status)
			}
			return nil, fmt.Errorf("wikipedia %q: %w", title, err)
		}
		select {
		case <-time.After(backoff):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		backoff *= 2
	}
}

func parseSummary(body []byte) (*clues.Wiki, error) {
	var s summaryResponse
	if err := json.Unmarshal(body, &s); err != nil {
		return nil, fmt.Errorf("decode wikipedia summary: %w", err)
	}
	extract := strings.TrimSpace(s.Extract)
	if s.Type != "standard" || extract == "" || s.ContentURLs.Desktop.Page == "" {
		return nil, nil
	}
	return &clues.Wiki{Title: s.Title, URL: s.ContentURLs.Desktop.Page, Summary: extract}, nil
}

// maxCandidates caps Wikipedia requests per clue.
const maxCandidates = 3

var articles = []string{"the ", "a ", "an "}

// WikiCandidates turns a clue's answer into Wikipedia titles to try, best first.
// A capitalized "The" is kept on the first try since it is usually part of a title.
func WikiCandidates(a clues.Answer) []string {
	seen := map[string]bool{}
	var out []string
	add := func(t string) {
		t = strings.Trim(t, `"' `)
		if t == "" || len(out) == maxCandidates || strings.ContainsAny(t, "?#[]{}|<>") {
			return
		}
		first, size := utf8.DecodeRuneInString(t)
		t = string(unicode.ToUpper(first)) + t[size:]
		if !seen[t] {
			seen[t] = true
			out = append(out, t)
		}
	}
	for _, r := range append([]string{a.CorrectResponse}, a.Alternates...) {
		t := strings.Trim(r, `"' `)
		if strings.HasPrefix(t, "The ") {
			add(t)
		}
		lower := strings.ToLower(t)
		for _, art := range articles {
			if strings.HasPrefix(lower, art) {
				t = t[len(art):]
				break
			}
		}
		add(t)
	}
	return out
}
