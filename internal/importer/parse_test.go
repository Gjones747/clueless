package importer

import (
	"reflect"
	"strings"
	"testing"

	"github.com/Gjones747/clueless/internal/clues"
)

func TestParseResponse(t *testing.T) {
	tests := []struct {
		raw     string
		correct string
		alts    []string
	}{
		{"the Jordan", "the Jordan", []string{}},
		{"(Andrew) Jackson", "Andrew Jackson", []string{"Jackson"}},
		{"(Edgar Rice) Burroughs", "Edgar Rice Burroughs", []string{"Burroughs"}},
		{"the Hubble (Space) Telescope", "the Hubble Space Telescope", []string{"the Hubble Telescope"}},
		{"a marionette (or a puppet)", "a marionette", []string{"a puppet"}},
		{"Eggo (Eggos accepted)", "Eggo", []string{"Eggos"}},
		{"motorhomes (RVs)", "motorhomes", []string{"RVs"}},
		{"Namibia (Namib Desert)", "Namibia", []string{}},
		{"an owl (from low)", "an owl", []string{}},
		{"Marlon Brando or Dustin Hoffman", "Marlon Brando or Dustin Hoffman", []string{"Marlon Brando", "Dustin Hoffman"}},
		{"Kim Carnes, Sheena Easton or Dolly Parton", "Kim Carnes, Sheena Easton or Dolly Parton", []string{"Kim Carnes", "Sheena Easton", "Dolly Parton"}},
		{`"To Be or Not to Be"`, `"To Be or Not to Be"`, []string{}},
		{"an ant/aunt", "an ant/aunt", []string{"an ant", "an aunt"}},
		{"happy/smiley face", "happy/smiley face", []string{"happy face", "smiley face"}},
		{`"20/20"`, `"20/20"`, []string{}},
		{"24/7", "24/7", []string{}},
		{"Natal/natal", "Natal/natal", []string{"Natal"}},
	}
	for _, tt := range tests {
		correct, alts := ParseResponse(tt.raw)
		if correct != tt.correct || !reflect.DeepEqual(alts, tt.alts) {
			t.Errorf("ParseResponse(%q) = %q, %q; want %q, %q", tt.raw, correct, alts, tt.correct, tt.alts)
		}
	}
}

func TestClean(t *testing.T) {
	got := Clean(`  Close relative of the pig, its name means "river horse\"  &amp; more\'s  `)
	want := `Close relative of the pig, its name means "river horse" & more's`
	if got != want {
		t.Errorf("Clean = %q, want %q", got, want)
	}
}

func TestNeedsMedia(t *testing.T) {
	media := []string{
		"(Sarah of the Clue Crew reports from Aswan, Egypt.) This island here in the Nile...",
		"(Kathie Lee and Hoda give the clue.) As Nick Charles says...",
		"[Hi, I'm Camryn Manheim] This D.C. university is named for...",
		"French composer known for the following: [Instrumental music plays]",
	}
	text := []string{
		"(Napoleon) My army defeated a combined Austrian-Russian force at this Czech town",
		"(8 letters) What the mouse said, or, with \"by\", describing narrow victory",
		"He designed an arboretum for UVa [the University of Virginia]",
		"The Madden video game cover curse claimed this QB",
	}
	for _, s := range media {
		if !NeedsMedia(s) {
			t.Errorf("NeedsMedia(%q) = false, want true", s)
		}
	}
	for _, s := range text {
		if NeedsMedia(s) {
			t.Errorf("NeedsMedia(%q) = true, want false", s)
		}
	}
}

func TestNeedsSpokenWord(t *testing.T) {
	spoken := []string{
		"You have the honor of spelling...",
		"Make yourself useful & spell...",
		"Phone home & then spell....",
		"Get onboard & cruise to the spelling of...",
		"This constellation always wins in Follow the Leda—Spell...",
	}
	text := []string{
		"How Aretha Franklin spelled what Rodney Dangerfield doesn't get",
		"Congratulations! Now spell this synonym...",
		"1984: Champ Daniel Greenblatt correctly spelled...",
		"U.S. president Dwight...",
		"Spell this word for the young of a goose that's also the surname of an actor named Ryan",
	}
	for _, s := range spoken {
		if !NeedsSpokenWord(s) {
			t.Errorf("NeedsSpokenWord(%q) = false, want true", s)
		}
	}
	for _, s := range text {
		if NeedsSpokenWord(s) {
			t.Errorf("NeedsSpokenWord(%q) = true, want false", s)
		}
	}
}

const sampleTSV = "round\tclue_value\tdaily_double_value\tcategory\tcomments\tanswer\tquestion\tair_date\tnotes\n" +
	"1\t100\t0\tLAKES & RIVERS\t\tRiver mentioned most often in the Bible\tthe Jordan\t1984-09-10\t\n" +
	"2\t800\t1500\tPRESIDENTS\t(Alex: Last names only.)\tHe was the hero of New Orleans\t(Andrew) Jackson\t1990-01-02\tTournament game 1.\n" +
	"3\t0\t0\tRIVERS\t\tIt's generally considered the longest river in the world\tthe Nile\t2009-03-12\t\n" +
	"1\t200\t0\tLAKES & RIVERS\t\tRiver mentioned most often in the Bible!\tThe Jordan\t2001-05-05\t\n" +
	"1\t400\t0\tSCIENCE\t\t(Jon of the Clue Crew shows a diagram on a monitor.) These cells...\tneurons\t2010-01-01\t\n" +
	"1\t400\t0\tBELLS\t\tAny one of the Baby Bells\t(1 of) Ameritech or NYNEX\t1995-01-01\t\n" +
	"1\t300\t0\tTHE DREADED SPELLING CATEGORY\t\tYou have the honor of spelling...\tP-R-I-V-I-L-E-G-E\t2000-12-25\t\n" +
	"1\tnope\t0\tBAD\t\ttext\tresponse\t1995-01-01\t\n" +
	"1\t400\t0\ttoo few fields\n"

func TestParse(t *testing.T) {
	var got []clues.Clue
	var dropped []string
	stats, err := Parse(strings.NewReader(sampleTSV), "test", func(c clues.Clue) error {
		got = append(got, c)
		return nil
	}, func(id string) { dropped = append(dropped, id) })
	if err != nil {
		t.Fatal(err)
	}
	wantSkipped := map[string]int{SkipDuplicate: 1, SkipMedia: 1, SkipOneOf: 1, SkipSpoken: 1, SkipBadRow: 2}
	if stats.Rows != 9 || stats.Kept != 3 || !reflect.DeepEqual(stats.Skipped, wantSkipped) {
		t.Fatalf("stats = %+v", stats)
	}
	// Content-filtered clues are reported for deletion; duplicates share a kept clue's ID and are not.
	wantDropped := []string{
		ClueID("(Jon of the Clue Crew shows a diagram on a monitor.) These cells...", "neurons"),
		ClueID("Any one of the Baby Bells", "(1 of) Ameritech or NYNEX"),
		ClueID("You have the honor of spelling...", "P-R-I-V-I-L-E-G-E"),
	}
	if !reflect.DeepEqual(dropped, wantDropped) {
		t.Errorf("dropped = %q, want %q", dropped, wantDropped)
	}

	dd := got[1]
	if dd.Round != clues.RoundDouble || dd.Value != 800 || !dd.IsDailyDouble ||
		dd.CategoryComment != "(Alex: Last names only.)" || dd.Notes != "Tournament game 1." ||
		dd.Answer.CorrectResponse != "Andrew Jackson" || !reflect.DeepEqual(dd.Answer.Alternates, []string{"Jackson"}) {
		t.Errorf("daily double clue = %+v", dd)
	}
	final := got[2]
	if final.Round != clues.RoundFinal || final.Value != clues.FinalValue || final.IsDailyDouble {
		t.Errorf("final clue = %+v", final)
	}
	if got[0].ID != ClueID("River mentioned most often in the Bible", "the jordan") || len(got[0].ID) != 24 {
		t.Errorf("clue ID %q is not the normalized text+response hash", got[0].ID)
	}
}

func TestParseRejectsUnknownHeader(t *testing.T) {
	_, err := Parse(strings.NewReader("a\tb\n1\t2\n"), "test", func(clues.Clue) error { return nil }, nil)
	if err == nil {
		t.Fatal("want error for unexpected header")
	}
}
