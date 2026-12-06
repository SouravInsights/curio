import type { Command } from "commander";

/**
 * `curio completions <shell>` — a completion script.
 *
 * Commander does not ship one, and the command list is small, so this writes a
 * plain word-list completion per shell. It completes the subcommands; flags are
 * few enough that listing them adds noise.
 */
export function completionScript(shell: string, program: Command): string {
  const commands = program.commands.map((command) => command.name()).sort();
  const words = commands.join(" ");

  switch (shell) {
    case "bash":
      return [
        "# curio completions for bash. Add to ~/.bashrc:",
        "#   eval \"$(curio completions bash)\"",
        "_curio() {",
        "  local cur prev",
        "  COMPREPLY=()",
        "  cur=\"${COMP_WORDS[COMP_CWORD]}\"",
        `  if [ "$COMP_CWORD" -eq 1 ]; then`,
        `    COMPREPLY=( $(compgen -W "${words}" -- "$cur") )`,
        "  fi",
        "  return 0",
        "}",
        "complete -F _curio curio",
      ].join("\n");

    case "zsh":
      return [
        "# curio completions for zsh. Add to ~/.zshrc:",
        "#   eval \"$(curio completions zsh)\"",
        "#compdef curio",
        "_curio() {",
        `  local -a commands`,
        `  commands=(${commands.join(" ")})`,
        "  _describe 'command' commands",
        "}",
        "compdef _curio curio",
      ].join("\n");

    case "fish":
      return commands
        .map((command) => `complete -c curio -n __fish_use_subcommand -a ${command}`)
        .join("\n");

    default:
      return [
        `No completion script for "${shell}".`,
        "Supported: bash, zsh, fish.",
        "Example: eval \"$(curio completions zsh)\"",
      ].join("\n");
  }
}
