package importer

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/Gjones747/clueless/internal/clues"
)

func TestWikiCandidates(t *testing.T) {
	tests := []struct {
		answer clues.Answer
		want   []string
	}{
		{clues.Answer{CorrectResponse: "the Nile", Alternates: []string{"Nile River", "Nile"}}, []string{"Nile", "Nile River"}},
		{clues.Answer{CorrectResponse: `"The Miracle Worker"`}, []string{"The Miracle Worker", "Miracle Worker"}},
		{clues.Answer{CorrectResponse: "loch"}, []string{"Loch"}},
		{clues.Answer{CorrectResponse: "a", Alternates: []string{"b", "c", "d"}}, []string{"A", "B", "C"}},
		{clues.Answer{CorrectResponse: "what?"}, nil},
	}
	for _, tt := range tests {
		if got := WikiCandidates(tt.answer); !reflect.DeepEqual(got, tt.want) {
			t.Errorf("WikiCandidates(%+v) = %q, want %q", tt.answer, got, tt.want)
		}
	}
}

func TestResolve(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("User-Agent") != UserAgent {
			t.Errorf("User-Agent = %q", r.Header.Get("User-Agent"))
		}
		title := strings.TrimPrefix(r.URL.Path, "/")
		switch title {
		case "Mercury":
			w.Write([]byte(`{"type":"disambiguation","title":"Mercury","extract":"Mercury may refer to:"}`))
		case "Busy":
			if calls.Add(1) == 1 {
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			fallthrough
		case "Nile", "Mercury_(planet)":
			w.Write([]byte(`{"type":"standard","title":"` + title + `","extract":"The ` + title + ` is...","content_urls":{"desktop":{"page":"https://en.wikipedia.org/wiki/` + title + `"}}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	wc := &WikiClient{HTTP: srv.Client(), BaseURL: srv.URL + "/"}
	ctx := context.Background()

	got, err := wc.Resolve(ctx, []string{"Nowhere", "Nile"})
	if err != nil || got == nil || got.Title != "Nile" || got.URL != "https://en.wikipedia.org/wiki/Nile" || got.Summary != "The Nile is..." {
		t.Errorf("Resolve(Nowhere, Nile) = %+v, %v", got, err)
	}
	if got, err := wc.Resolve(ctx, []string{"Mercury"}); got != nil || err != nil {
		t.Errorf("disambiguation page = %+v, %v; want nil", got, err)
	}
	if got, err := wc.Resolve(ctx, []string{"Mercury", "Mercury (planet)"}); err != nil || got == nil || got.Title != "Mercury_(planet)" {
		t.Errorf("Resolve(Mercury, Mercury (planet)) = %+v, %v", got, err)
	}
	if testing.Short() {
		return
	}
	if got, err := wc.Resolve(ctx, []string{"Busy"}); err != nil || got == nil {
		t.Errorf("retry after 429 = %+v, %v", got, err)
	}
}
