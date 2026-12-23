// Package migrations holds the numbered SQL files, built into the program.
package migrations

import "embed"

// FS contains every migration. Never edit a merged file; add the next number.
//
//go:embed *.sql
var FS embed.FS
