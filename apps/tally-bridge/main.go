// Coridawn Desktop Bridge (Bridge v2 Windows Connector)
//
// Double-click to open the Desktop Bridge connector window, or run headless CLI:
//
//	tally-bridge.exe --dev --headless --server http://localhost:3000 --tally-port 9000 --code JD57-TGAJ
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/indisoftpro/tally-bridge/internal/app"
	"github.com/indisoftpro/tally-bridge/internal/daemon"
	"github.com/indisoftpro/tally-bridge/internal/desktopui"
	"github.com/indisoftpro/tally-bridge/internal/tray"
)

func main() {
	var (
		serverFlag    string
		cloudAlias    string
		codeFlag      string
		tallyPortFlag int
		headlessFlag  bool
		devFlag       bool
		onceFlag      bool
		dataDirFlag   string
	)

	flag.StringVar(&serverFlag, "server", "", "Coridawn server URL (defaults to https://app.coridawn.com; custom URLs require --dev)")
	flag.StringVar(&cloudAlias, "cloud", "", "Alias for --server")
	flag.StringVar(&codeFlag, "code", "", "8-character pairing code from Settings > Desktop Bridge (e.g. JD57-TGAJ)")
	flag.IntVar(&tallyPortFlag, "tally-port", app.DefaultTallyPort, "TallyPrime XML HTTP port (default 9000)")
	flag.BoolVar(&headlessFlag, "headless", false, "Run without launching the desktop GUI window")
	flag.BoolVar(&devFlag, "dev", false, "Allow non-production loopback server URLs in UI/CLI")
	flag.BoolVar(&onceFlag, "once", false, "Run one poll/sync cycle and exit cleanly (headless automation)")
	flag.StringVar(&dataDirFlag, "data-dir", "", "Override state/DPAPI storage directory (default %LOCALAPPDATA%\\Coridawn\\TallyBridge)")
	flag.Parse()

	chosenServer := strings.TrimSpace(serverFlag)
	if chosenServer == "" {
		chosenServer = strings.TrimSpace(cloudAlias)
	}

	logger := daemon.NewRedactedLogger(os.Stderr)
	dataDir := strings.TrimSpace(dataDirFlag)
	if dataDir == "" {
		dataDir = app.DefaultDataDir()
	}

	var instLock *app.InstanceLock
	if !headlessFlag && !onceFlag {
		var existingURL string
		var acquired bool
		instLock, existingURL, acquired = app.TryAcquireSingleInstance(dataDir)
		if !acquired {
			if existingURL != "" {
				_ = desktopui.LaunchWindow(existingURL, app.UIProfileDir(dataDir))
			}
			return
		}
		defer instLock.Close()
	}

	var trayCtrl tray.Controller
	if headlessFlag || onceFlag {
		trayCtrl = tray.NewNoopController()
	} else {
		trayCtrl = tray.NewPlatformController()
		_ = trayCtrl.Start()
		defer func() { _ = trayCtrl.Close() }()
	}

	rt, err := app.NewRuntime(app.Options{
		DataDir:   dataDir,
		DevMode:   devFlag,
		ServerURL: chosenServer,
		TallyPort: tallyPortFlag,
		Tray:      trayCtrl,
		Logger:    logger,
	})
	if err != nil {
		fmt.Fprintf(os.Stderr, "Configuration error: %v\n", err)
		os.Exit(1)
	}

	if strings.TrimSpace(codeFlag) != "" {
		if err := rt.Pair(codeFlag, chosenServer, tallyPortFlag); err != nil {
			fmt.Fprintf(os.Stderr, "Pairing failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("Device paired with Coridawn Desktop Bridge.")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if onceFlag {
		_, stepErr := rt.StepOnce(ctx)
		if stepErr != nil {
			fmt.Fprintf(os.Stderr, "Sync cycle error: %v\n", stepErr)
			os.Exit(1)
		}
		return
	}

	if !headlessFlag {
		uiSrv, err := desktopui.NewServer(rt, stop)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Failed to start local UI server: %v\n", err)
			os.Exit(1)
		}
		defer func() {
			shutCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			_ = uiSrv.Close(shutCtx)
		}()

		if instLock != nil {
			instLock.RecordUIURL(uiSrv.URL())
		}

		// Probe Tally before opening window so initial badge is immediately accurate.
		snap := rt.StatusSnapshot()
		_, _ = rt.ProbeTally(snap.TallyPort)

		if err := desktopui.LaunchWindow(uiSrv.URL(), app.UIProfileDir(dataDir)); err != nil {
			fmt.Fprintf(os.Stderr, "Open %s in your browser to use Coridawn Desktop Bridge.\n", uiSrv.URL())
		}
	}

	rt.RunLoop(ctx)
}
