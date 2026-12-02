const fs = require('fs');

const managerGo = `package workshop

import (
	"archive/zip"
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"dashmatch/internal/logger"
)

type MapInfo struct {
	ID         string \`json:"id"\`
	Title      string \`json:"title"\`
	FileName   string \`json:"file_name"\`
	FilePath   string \`json:"file_path"\`
	PreviewURL string \`json:"preview_url"\`
	SizeBytes  int64  \`json:"size_bytes"\`
	SizeMB     string \`json:"size_mb"\`
	UpdatedAt  string \`json:"updated_at"\`
}

type steamPublishedFileDetail struct {
	PublishedFileID string \`json:"publishedfileid"\`
	Result          int    \`json:"result"\`
	Title           string \`json:"title"\`
	PreviewURL      string \`json:"preview_url"\`
	FileSize        string \`json:"file_size"\`
	FileName        string \`json:"filename"\`
}

type steamAPIResponse struct {
	Response struct {
		Result               int                        \`json:"result"\`
		ResultCount          int                        \`json:"resultcount"\`
		PublishedFileDetails []steamPublishedFileDetail \`json:"publishedfiledetails"\`
	} \`json:"response"\`
}

// ExtractCleanID extracts the numeric Workshop ID from a URL or raw string
func ExtractCleanID(input string) string {
	trimmed := strings.TrimSpace(input)
	if strings.Contains(trimmed, "id=") {
		parts := strings.Split(trimmed, "id=")
		if len(parts) > 1 {
			var b strings.Builder
			for _, c := range parts[1] {
				if c >= '0' && c <= '9' {
					b.WriteRune(c)
				} else {
					break
				}
			}
			if b.Len() > 0 {
				return b.String()
			}
		}
	}
	var b strings.Builder
	for _, c := range trimmed {
		if c >= '0' && c <= '9' {
			b.WriteRune(c)
		}
	}
	return b.String()
}

func FetchWorkshopDetails(mapID string) (*steamPublishedFileDetail, error) {
	apiURL := "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/"
	formData := url.Values{
		"itemcount":            {"1"},
		"publishedfileids[0]": {mapID},
	}

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.PostForm(apiURL, formData)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("steam api status: %d", resp.StatusCode)
	}

	var parsed steamAPIResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	if len(parsed.Response.PublishedFileDetails) == 0 || parsed.Response.PublishedFileDetails[0].Result != 1 {
		return nil, fmt.Errorf("карта с ID %s не найдена в мастерской Steam", mapID)
	}

	return &parsed.Response.PublishedFileDetails[0], nil
}

func fileExists(path string) bool {
	info, err := os.Stat(path)
	if err != nil {
		return false
	}
	return !info.IsDir()
}

func dirExists(path string) bool {
	info, err := os.Stat(path)
	if err != nil {
		return false
	}
	return info.IsDir()
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	_ = os.MkdirAll(filepath.Dir(dst), 0755)
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	return err
}

func downloadSteamCmd(destDir string) error {
	const steamCmdURL = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip"
	client := &http.Client{Timeout: 90 * time.Second}
	resp, err := client.Get(steamCmdURL)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("http error: %d", resp.StatusCode)
	}

	tmpZip, err := os.CreateTemp("", "steamcmd-*.zip")
	if err != nil {
		return err
	}
	defer os.Remove(tmpZip.Name())

	if _, err := io.Copy(tmpZip, resp.Body); err != nil {
		_ = tmpZip.Close()
		return err
	}
	_ = tmpZip.Close()

	r, err := zip.OpenReader(tmpZip.Name())
	if err != nil {
		return err
	}
	defer r.Close()

	for _, f := range r.File {
		fpath := filepath.Join(destDir, f.Name)
		if f.FileInfo().IsDir() {
			_ = os.MkdirAll(fpath, os.ModePerm)
			continue
		}

		_ = os.MkdirAll(filepath.Dir(fpath), os.ModePerm)
		outFile, err := os.OpenFile(fpath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, f.Mode())
		if err != nil {
			return err
		}

		rc, err := f.Open()
		if err != nil {
			_ = outFile.Close()
			return err
		}

		_, err = io.Copy(outFile, rc)
		_ = outFile.Close()
		_ = rc.Close()
		if err != nil {
			return err
		}
	}

	return nil
}

func getSteamCmdDir(csgoDir string) string {
	localApp := os.Getenv("LOCALAPPDATA")
	if localApp != "" {
		p := filepath.Join(localApp, "DashMatch", "steamcmd")
		_ = os.MkdirAll(p, 0755)
		return p
	}
	p := filepath.Join(os.TempDir(), "dashmatch_steamcmd")
	_ = os.MkdirAll(p, 0755)
	return p
}

// ListDownloadedMaps returns all workshop maps located in csgo/maps/workshop
func ListDownloadedMaps(csgoDir string) ([]MapInfo, error) {
	if csgoDir == "" {
		return nil, fmt.Errorf("csgo directory is not specified")
	}

	workshopDir := filepath.Join(csgoDir, "maps", "workshop")
	_ = os.MkdirAll(workshopDir, 0755)

	entries, err := os.ReadDir(workshopDir)
	if err != nil {
		return nil, err
	}

	var list []MapInfo
	for _, entry := range entries {
		if entry.IsDir() {
			mapID := entry.Name()
			subDir := filepath.Join(workshopDir, mapID)
			subFiles, err := os.ReadDir(subDir)
			if err != nil {
				continue
			}

			var infoMeta MapInfo
			metaFile := filepath.Join(subDir, "info.json")
			if fileExists(metaFile) {
				if b, err := os.ReadFile(metaFile); err == nil {
					_ = json.Unmarshal(b, &infoMeta)
				}
			}

			for _, f := range subFiles {
				if !f.IsDir() && strings.HasSuffix(strings.ToLower(f.Name()), ".vpk") {
					info, err := f.Info()
					if err != nil {
						continue
					}
					sizeMB := fmt.Sprintf("%.1f MB", float64(info.Size())/(1024*1024))
					title := infoMeta.Title
					if title == "" {
						title = strings.TrimSuffix(f.Name(), ".vpk")
					}
					list = append(list, MapInfo{
						ID:         mapID,
						Title:      title,
						FileName:   f.Name(),
						FilePath:   filepath.Join(subDir, f.Name()),
						PreviewURL: infoMeta.PreviewURL,
						SizeBytes:  info.Size(),
						SizeMB:     sizeMB,
						UpdatedAt:  info.ModTime().Format("02.01.2006 15:04"),
					})
				}
			}
		}
	}

	return list, nil
}

// DownloadMap downloads a CS2 Workshop Map using SteamCMD without opening console windows
func DownloadMap(csgoDir, workshopInput string) (string, error) {
	cleanID := ExtractCleanID(workshopInput)
	if cleanID == "" {
		return "", fmt.Errorf("некорректный ID карты или ссылка на Workshop")
	}

	if csgoDir == "" {
		return "", fmt.Errorf("путь к CS2 не настроен")
	}

	details, err := FetchWorkshopDetails(cleanID)
	mapTitle := cleanID
	previewURL := ""
	if err == nil && details != nil {
		if details.Title != "" {
			mapTitle = details.Title
		}
		previewURL = details.PreviewURL
	}

	steamCmdDir := getSteamCmdDir(csgoDir)
	steamCmdExe := filepath.Join(steamCmdDir, "steamcmd.exe")

	if !fileExists(steamCmdExe) {
		log.Printf("[Workshop] Загрузка SteamCMD в %s...", steamCmdDir)
		logger.Log(fmt.Sprintf("[Workshop] Первичная загрузка SteamCMD (ID: %s)...", cleanID))
		if err := downloadSteamCmd(steamCmdDir); err != nil {
			return "", fmt.Errorf("ошибка загрузки SteamCMD: %w", err)
		}
	}

	log.Printf("[Workshop] Запуск скачивания карты «%s» (ID: %s)...", mapTitle, cleanID)
	logger.Log(fmt.Sprintf("[Workshop] Начинаем скачивание карты «%s» (#%s)...", mapTitle, cleanID))

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()

	args := []string{
		"+@ShutdownOnFailedCommand", "1",
		"+@NoPromptForPassword", "1",
		"+login", "anonymous",
		"+workshop_download_item", "730", cleanID,
		"+quit",
	}

	cmd := exec.CommandContext(ctx, steamCmdExe, args...)
	cmd.Dir = steamCmdDir
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x08000000, // CREATE_NO_WINDOW
	}

	stdoutPipe, err := cmd.StdoutPipe()
	if err != nil {
		return "", fmt.Errorf("stdout pipe error: %w", err)
	}
	stderrPipe, err := cmd.StderrPipe()
	if err != nil {
		return "", fmt.Errorf("stderr pipe error: %w", err)
	}

	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("ошибка запуска SteamCMD: %w", err)
	}

	scanner := bufio.NewScanner(io.MultiReader(stdoutPipe, stderrPipe))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line != "" {
			if strings.Contains(line, "Downloading item") ||
				strings.Contains(line, "Success.") ||
				strings.Contains(line, "downloading") ||
				strings.Contains(line, "Update state") ||
				strings.Contains(line, "Connecting anonymously") {
				logger.Log(fmt.Sprintf("[SteamCMD] %s", line))
			}
			log.Printf("[SteamCMD] %s", line)
		}
	}

	_ = cmd.Wait()

	// Find downloaded map
	possibleDirs := []string{
		filepath.Join(steamCmdDir, "steamapps", "workshop", "content", "730", cleanID),
		filepath.Join(os.TempDir(), "dashmatch_steamcmd", "steamapps", "workshop", "content", "730", cleanID),
		filepath.Join(filepath.Dir(csgoDir), "steamapps", "workshop", "content", "730", cleanID),
	}

	var downloadedDir string
	for _, dir := range possibleDirs {
		if dirExists(dir) {
			downloadedDir = dir
			break
		}
	}

	if downloadedDir == "" {
		return "", fmt.Errorf("SteamCMD завершил работу, но папка с картой %s не найдена", cleanID)
	}

	destWorkshopDir := filepath.Join(csgoDir, "maps", "workshop", cleanID)
	_ = os.MkdirAll(destWorkshopDir, 0755)

	foundVpk := ""
	files, _ := os.ReadDir(downloadedDir)
	for _, f := range files {
		if !f.IsDir() && strings.HasSuffix(strings.ToLower(f.Name()), ".vpk") {
			src := filepath.Join(downloadedDir, f.Name())
			dst := filepath.Join(destWorkshopDir, f.Name())
			_ = copyFile(src, dst)
			foundVpk = f.Name()
		}
	}

	if foundVpk == "" {
		return "", fmt.Errorf("в загруженных файлах карты отсутствует файл с расширением .vpk")
	}

	// Save info.json metadata
	meta := MapInfo{
		ID:         cleanID,
		Title:      mapTitle,
		FileName:   foundVpk,
		FilePath:   filepath.Join(destWorkshopDir, foundVpk),
		PreviewURL: previewURL,
		UpdatedAt:  time.Now().Format("02.01.2006 15:04"),
	}
	if b, err := json.MarshalIndent(meta, "", "  "); err == nil {
		_ = os.WriteFile(filepath.Join(destWorkshopDir, "info.json"), b, 0644)
	}

	log.Printf("[Workshop] [OK] Карта «%s» (%s) успешно установлена в %s", mapTitle, foundVpk, destWorkshopDir)
	logger.Log(fmt.Sprintf("[Workshop] ✓ Карта «%s» успешно установлена в CS2!", mapTitle))
	return fmt.Sprintf("Карта «%s» успешно загружена и готова к игре!", mapTitle), nil
}

// DeleteMap deletes a workshop map from csgo/maps/workshop/<id>
func DeleteMap(csgoDir, cleanID string) error {
	if csgoDir == "" || cleanID == "" {
		return fmt.Errorf("не указан путь или ID карты")
	}
	targetDir := filepath.Join(csgoDir, "maps", "workshop", cleanID)
	return os.RemoveAll(targetDir)
}
`;

fs.writeFileSync('C:\\Users\\Николай\\Desktop\\DashMatch\\internal\\workshop\\manager.go', managerGo, 'utf8');
console.log('Updated manager.go');
