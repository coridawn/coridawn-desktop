// Coridawn Desktop Bridge (Bridge v2 Windows Connector)
//
// Double-click to open the Coridawn Bridge desktop window, or run headless CLI:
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
		trayStartFlag bool
		openURIFlag   string
		dataDirFlag   string
	)

	flag.StringVar(&serverFlag, "server", "", "Coridawn server URL (release defaults to https://app.coridawn.com; --dev defaults to http://localhost:3000)")
	flag.StringVar(&cloudAlias, "cloud", "", "Alias for --server")
	flag.StringVar(&codeFlag, "code", "", "8-character pairing code from Settings > Desktop Bridge (e.g. JD57-TGAJ)")
	flag.IntVar(&tallyPortFlag, "tally-port", app.DefaultTallyPort, "TallyPrime XML HTTP port (default 9000)")
	flag.BoolVar(&headlessFlag, "headless", false, "Run without launching the desktop GUI window")
	flag.BoolVar(&devFlag, "dev", false, "Local Dev Mode (defaults to http://localhost:3000 and allows loopback URLs)")
	flag.BoolVar(&onceFlag, "once", false, "Run one poll/sync cycle and exit cleanly (headless automation)")
	flag.BoolVar(&trayStartFlag, "tray-start", false, "Start minimized in background tray (Windows startup launch)")
	flag.StringVar(&openURIFlag, "open-uri", "", "Handle coridawn-bridge:// protocol invocation")
	flag.StringVar(&dataDirFlag, "data-dir", "", "Override state/DPAPI storage directory (default %LOCALAPPDATA%\\Coridawn\\TallyBridge)")
	flag.Parse()

	openURI := strings.TrimSpace(openURIFlag)
	if openURI == "" {
		for _, a := range flag.Args() {
			if desktopui.IsProtocolURI(a) {
				openURI = strings.TrimSpace(a)
				break
			}
		}
	}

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
		var acquired bool
		instLock, _, acquired = app.TryAcquireSingleInstance(dataDir, openURI, nil)
		if !acquired {
			return
		}
		defer instLock.Close()
		_ = desktopui.EnsureProtocolRegistered(devFlag)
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
			instLock.SetFocusHandler(func(incomingURI string) {
				if incomingURI != "" {
					if parsed, parseErr := desktopui.ParseProtocolURI(incomingURI, devFlag); parseErr == nil && parsed.Action == "pair" {
						rt.HandleProtocolPair(parsed.Code, parsed.ServerURL, parsed.Path)
					}
				}
				_ = desktopui.FocusOrLaunchWindow(uiSrv.URL(), app.UIProfileDir(dataDir))
			})
		}

		if openURI != "" {
			if parsed, parseErr := desktopui.ParseProtocolURI(openURI, devFlag); parseErr == nil && parsed.Action == "pair" {
				rt.HandleProtocolPair(parsed.Code, parsed.ServerURL, parsed.Path)
			}
		}

		// Probe Tally once at startup before opening window so initial indicator is immediately accurate.
		snap := rt.StatusSnapshot()
		_, _ = rt.ProbeTallyForce(snap.TallyPort)

		if !trayStartFlag || openURI != "" {
			if err := desktopui.FocusOrLaunchWindow(uiSrv.URL(), app.UIProfileDir(dataDir)); err != nil {
				fmt.Fprintf(os.Stderr, "Open %s in your browser to use Coridawn Bridge.\n", uiSrv.URL())
			}
		}
	}

	rt.RunLoop(ctx)
}
