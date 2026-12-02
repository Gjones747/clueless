package importer

import (
	"archive/zip"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// DefaultDatasetURL is jwolle1/jeopardy_clue_dataset, a cleaned export of J! Archive
// with media clues already removed.
const DefaultDatasetURL = "https://github.com/jwolle1/jeopardy_clue_dataset/releases/download/v42/jeopardy_dataset_seasons_1-42.zip"

// OpenDataset opens the combined clue TSV from a local .tsv/.zip or an http(s) URL.
// Downloads are cached in cacheDir so re-runs don't fetch again.
func OpenDataset(src, cacheDir string) (io.ReadCloser, error) {
	if strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
		local, err := download(src, cacheDir)
		if err != nil {
			return nil, err
		}
		src = local
	}
	if !strings.EqualFold(filepath.Ext(src), ".zip") {
		return os.Open(src)
	}
	zr, err := zip.OpenReader(src)
	if err != nil {
		return nil, fmt.Errorf("open zip: %w", err)
	}
	for _, f := range zr.File {
		name := path.Base(f.Name)
		if strings.HasPrefix(name, "combined_") && strings.HasSuffix(name, ".tsv") {
			rc, err := f.Open()
			if err != nil {
				zr.Close()
				return nil, err
			}
			return zipEntry{rc, zr}, nil
		}
	}
	zr.Close()
	return nil, fmt.Errorf("%s: no combined_*.tsv inside", src)
}

type zipEntry struct {
	io.ReadCloser
	zip *zip.ReadCloser
}

func (z zipEntry) Close() error {
	z.ReadCloser.Close()
	return z.zip.Close()
}

func download(src, cacheDir string) (string, error) {
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		return "", err
	}
	dest := filepath.Join(cacheDir, path.Base(src))
	if _, err := os.Stat(dest); err == nil {
		return dest, nil
	}
	req, err := http.NewRequest(http.MethodGet, src, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", UserAgent)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("download dataset: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download dataset: HTTP %d", resp.StatusCode)
	}
	tmp, err := os.CreateTemp(cacheDir, "download-*")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	if _, err := io.Copy(tmp, resp.Body); err != nil {
		tmp.Close()
		return "", fmt.Errorf("download dataset: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	return dest, os.Rename(tmp.Name(), dest)
}
