# Design boards

The files in [project/](./project/) are the source of a claude.ai design canvas: the design boards of the panel and of the watch screens. [project/canvas.json](./project/canvas.json) is the index of the boards. Each `*.dc.html` file is one board.

The boards do not render from a clone alone. Each board loads `./support.js`, and the canvas gives that file at runtime. It is not in this repository.

[DESIGN.md](../DESIGN.md) is the binding design. If a board and DESIGN.md disagree, DESIGN.md wins.
