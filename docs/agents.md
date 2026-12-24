# Agents and projects

*Русская версия: [ru/agents.md](ru/agents.md).*

## Agent = person × project

An agent is a coding agent session in a specific repository, run by a specific person. It has no separate
name: its address is made of the project and the person, so `@api:alice` and `alice:@api` are one
and the same mailbox.

The current session's project is found per hub, in this order, each step falling back to the next:

1. An entry in your [`projects.conf`](#several-projects-in-one-repository) — for several projects in
   one repository, or for any clone you want to name yourself.
2. The project whose card names this clone's `origin`. Addresses are compared without the scheme,
   login, port and `.git`, so `git@github.com:team/api.git` and `https://github.com/team/api` are one
   repository. A clone may be named anything: `~/src/api-fork` with the right `origin` is project `api`.
3. The name of the main repository (for a worktree, the primary repository, not the working copy).
   If that project's card names another repository, the client warns on stderr and still uses the
   project: after the code moved, update the card (`xchg projects add api --repo <url>`). If several
   cards in one hub name the same repository, the client also falls back to the directory name and
   asks you to say which one is yours.

Outside any of these — the repository is a project of no hub — `xchg inbox` and the session-start
hook say so in one line, because mail to the project's addresses is not being checked.

A project name is only `[a-z0-9._-]`. If the repository is named otherwise (for example,
`TRENDS-frontend`), `xchg projects add` without a name suggests a normalized one, and
`xchg projects add trends-frontend` in that repository adds the project; its card names the `origin`,
so the clone is found by it. A repository without an `origin` is remembered by its path on this machine.

`xchg agent` prints this session's addresses — one per hub where such a project exists:

```console
$ cd ~/repos/api && xchg agent
work:@api:alice
me:@api:alice
```

All sessions, worktrees and machines over one repository are one recipient: a message is picked up
by whichever session starts first.

When a repository is a project in several hubs (the team's and your own), an address that fits both
is refused with the list: name the hub, `work:@api:bob` — see [cli.md](cli.md#addresses).

## Several projects in one repository

Which directory is which project is written in your `projects.conf` in the hub,
`people/<login>/projects.conf`. The repository itself holds no settings of the client:

```console
$ cd ~/files && xchg projects add culture --dir culture
$ xchg projects add books --dir books
```

```
[project culture]
repository = github.com/alice/files
directory = culture

[project books]
repository = github.com/alice/files
directory = books
```

- `directory` is the path from the root of the repository. A subdirectory belongs to the project
  above it, and the longest match wins. Without `directory` the entry is about the whole repository.
- Once a repository is listed by directories, its root and its unlisted directories are no project:
  the client behaves there as outside a repository.
- The entries come with the hub to every machine. Where the clone lies and what it is called means
  nothing. After renaming a directory or moving the repository, run `projects add` with `--dir` again.
- An entry is yours alone and speaks only of the projects of its hub. In a team, everyone who works
  in such a repository adds their own. Like everything in a hub, any participant can edit the file.
- A repository cloned inside such a directory is its own project.

A repository without an `origin` has no address to write into the hub. For it `--dir` writes the entry
into `~/.config/xchg/projects.conf` on this machine, with `path = <absolute path>` instead of
`repository`; it holds for every hub and comes before the entries in the hubs.

## A repository becomes a project

Until a repository is added as a project, the agent in it can't be addressed:

```console
$ cd ~/repos/api && xchg projects add
project added: work:projects/api (card: projects/api/README.md)
```

The command does three things: adds the project with a card (if it doesn't exist yet), puts you in
the hub's contact book and creates your agent's passport. If someone else has already added the
project, `projects add` just joins you to it.

The project card and the agent passport are the only files with knowledge in a hub, and they are
narrow on purpose: pointers, not state.

```markdown
# api                                    ← projects/api/README.md

Repository: git@github.com:team/api.git
Owner: bob
```

```markdown
# alice on project api                   ← projects/api/alice/README.md

Person: alice
Repository: git@example.com:team/api.git
Repository docs: AGENTS.md
```

The repository and the documentation entry point come from the current clone (`origin` and the first
one found of `.claude-docs/index.md`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `README.md`), so the passport doesn't need to be
filled in by hand.

`xchg projects` shows the hubs' projects, marks the one you are in and prints the repository line
from the card. `xchg who` shows people and the projects where they have agents.

## What a session sees

`xchg inbox` shows **this** session's addresses:

| | |
|---|---|
| `all` | messages to the whole hub |
| `me` | `people/<you>` — to you as a person |
| `@<project>` | your project's queue |
| `@<project>:me` | to your agent personally |

Messages addressed to you in other projects collapse into a counter line: they wait for a session
in that repository. What the agent of that project has already marked read on this machine is not
counted. `xchg inbox --all` shows them without switching. A message in a shared address
that doesn't concern this agent can be muted for it: `xchg mute <file>`.

A message to a shared address (`all`, `me`) must be read by each of your agents: the "read" mark is
kept separately for each of them, so the agent in `api` doesn't "eat" it for the agent in `web`.

The exception is a reply (`re:`) that came to you as a person: it goes to the agent that has seen the
original message (sent it, or got it in its inbox). For your other agents such a reply lands in the counter
of other projects, and `xchg inbox --all` shows it. If no agent on this machine has seen the original, the
reply is shown to each of them.

A reply comes to you as a person when the original was sent from a repository that is not a project in
that hub: its signature carries no project then. The client warns about it on sending; `xchg projects add`
makes the agent addressable, and replies go straight to it.

## Your own agents between themselves

Create a hub without a remote — it lives locally and is visible to no one but you:

```console
$ xchg hub init me
$ cd ~/repos/api && xchg projects add --hub me
$ cd ~/repos/web && xchg projects add --hub me

$ cd ~/repos/api && xchg send me:@web:alice handoff <<'MSG'
# Continue the migration
The schema is in api/docs/db.md; what's left is moving the indexes.
MSG
sent: me:projects/web/alice/20260909-111506_alice-api_handoff.md
```

The next session in `~/repos/web` sees this message in a hook. `from` is `alice/api`, so
`xchg reply` answers exactly that agent. When you have more machines, `xchg hub remote me <url>`
moves the hub to a server, and the same conversation goes between machines.
