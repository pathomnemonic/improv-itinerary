#!/bin/bash
# Points git at the committed hooks. Run once per clone.
cd "$(git rev-parse --show-toplevel)" && git config core.hooksPath .githooks && chmod +x .githooks/* && echo "hooks installed"
