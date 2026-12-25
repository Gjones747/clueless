package importer

import (
	"reflect"
	"strings"
	"testing"
)

func TestReadOverrides(t *testing.T) {
	in := `{"response":"John F. Kennedy","alternates":["JFK"]}

{"response":"John F. Kennedy","alternates":["JFK","Jack Kennedy"]}
{"title":"Mercury (planet)","ids":["a","b"]}
{"title":"Mercury (planet)","ids":["c"]}
`
	got, err := ReadOverrides(strings.NewReader(in))
	if err != nil {
		t.Fatal(err)
	}
	want := Overrides{
		Alternates: map[string][]string{"John F. Kennedy": {"JFK", "Jack Kennedy"}},
		Titles:     map[string][]string{"Mercury (planet)": {"a", "b", "c"}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("ReadOverrides = %+v, want %+v", got, want)
	}
}

func TestReadOverridesRejectsBadLines(t *testing.T) {
	for _, in := range []string{
		`{"response":"x"}`,
		`{"title":"X"}`,
		`{"response":"x","alternates":["y"],"title":"X","ids":["a"]}`,
		`not json`,
	} {
		if _, err := ReadOverrides(strings.NewReader(in)); err == nil {
			t.Errorf("ReadOverrides(%s) = nil error, want one", in)
		}
	}
}
