---
tags: [memory/repo, architecture]
---
# Устройство `bin/xchg`

Один файл, секции сверху вниз:

1. **Утилиты** — `die/udie/warn`, `meta` (поле frontmatter), `title`, `body_of`, `plural`, `rel_time`.
2. **Конфиг** — `parse_conf` (awk печатает `G/H/S/E` строки с TAB, bash раскладывает через `hub_new/hub_set` в параллельные массивы `HUBS/HUB_PATHS/HUB_REMOTES/HUB_LOGINS`; читать — `hub_path/hub_remote/hub_login`, искать — `hub_idx`), `load_conf`, правки `conf_set_global/conf_set_hub/conf_rm_hub/conf_add_hub` (awk → tmp → mv), `ensure_conf`, `check_contract`.
3. **Синхронизация** — `hub_sync` (pull одного хаба и дотолкнуть то, что не ушло после неудачного push; стампы в `.git/xchg-last-sync`, `.git/xchg-unavail`), `sync_hubs` (параллельно, дедлайн 20 с), `self_update`, `hub_push` (commit + pull --rebase + push ×3).
4. **Люди и проекты** — `resolve_user` (только contacts.md: сначала точный логин, потом имя/алиасы; python3 casefold или awk), `user_gone` (каталог people/ без строки — только для текста ошибки «is no longer in hub»), `has_project`, `user_projects` (участие выводится из каталогов агентов), `register_me` и `agent_passport` (авторегистрация при `hub add/init` и `projects add`).
5. **Адреса** — `parse_addr` → `A_HUB/A_REL/A_LABEL` (части в любом порядке, хаб выводится из содержимого), `addr_label` (обратно в короткую метку), `locate` (файл по `хаб:путь`, абсолютному пути или единственному совпадению).
6. **Агент** — `repo_root`, `resolve_projects` (один раз в `main`: `CUR_PROJECT` — ответ клона, `CUR_HUB_PROJECTS` — проект на каждый хаб: запись в `projects.conf` (`conf_project`, один awk на существующий файл: сначала `LOCAL_PROJECTS`, он действует во всех хабах, потом `hub_projects` каждого хаба; репозиторий расписан, а папки в нём нет — `DIR_UNLISTED`, проекта нет; пишет `set_conf_project` из `projects add --dir`) → карточка, чья `Repository:` совпала с origin после `norm_repo`/`card_matches`, один awk на хаб → basename с предупреждением при расхождении карточки), `cur_project [hub]`, `project_known`, `project_norm` (имя репозитория → допустимое имя проекта), `set_card_repo` (`projects add --repo` на существующем проекте), `sender_id` (`user/project`), `use_project` (`--project`, `XCHG_PROJECT`), `need_agent` (отправка без проекта — отказ, `--as-person` — подпись одним человеком), `addressed_project` (`reply` вне репозитория отвечает агентом, которому писали), `my_addrs` (адреса сессии), `other_addrs` (мои адреса в других проектах), `cmd_agent`.
7. **Сообщения** — `msg_files` (без карточек и подкаталогов), `kind_of`, `cursor_file`/`mark_read` (курсор на пару агент+адрес, лежит в `.git/xchg-read/`), `scan_addrs` + программа `SCAN_AWK` (один awk на хаб: сам читает файлы меток и заголовки писем, печатает строки ящика; заглушённое и прочитанное пропускает, в личном адресе делит ответы на свои и чужие по спискам показанного), `write_msg`, `warn_secrets`.
8. **Команды** — `cmd_inbox` (+`inbox_lines`, `digest_lines` — хук выше `CFG_DIGEST` строк: задачи построчно, сообщения — одной строкой на отправителя × адрес, `record_shown` — одна запись на хаб, `others_note`, `unsent_warn`), `cmd_wait` (+`shown_file`/`mark_shown`; «только непоказанное» — флаг `UNSHOWN`, его проверяет `scan_addrs`), `cmd_mute` (+`muted_file`/`set_muted`), `contacts_note` (+`contacts_file`/`contacts_rows`: знакомство с книгой и её изменения, по агенту), `read_hook_input` (событие и `cwd` хука из JSON на stdin; вызывается в `main` до `resolve_projects`), `cmd_read`, `cmd_seen`, `cmd_sent`, `cmd_thread` (+`hist_find`/`msg_field`/`msg_title` — чтение закрытых задач из истории), `send_common`/`cmd_send`/`cmd_post`, `cmd_reply` (оба зовут `warn_no_project`), `cmd_claim` (+`claim_owner`), `cmd_done`, `cmd_forward`, `cmd_who`, `cmd_contact`, `cmd_projects`/`cmd_project_add`, `cmd_hubs`/`cmd_hub`/`init_hub_repo` (скелет хаба — `lay_skeleton`, его же приводит к версии `hub_upgrade`; `template:` в README хаба — релиз клиента из `client_release`, сравнение `version_gt`), `cmd_log`, `cmd_sync`, `cmd_install`, `cmd_status`, `cmd_help`.
9. **Диспетчер** — функция `main`: `help`/`version` обрабатываются до чтения конфига; файл заканчивается строкой `main "$@"; exit $?`.

## Потоки

- **Хук** `xchg inbox --brief [--max-age 300]`: `read_hook_input` (включая `cwd`) до `resolve_projects` → `sync_hubs` → для каждого хаба `my_addrs` → `scan_addrs` → счётчик других проектов и неотправленного. Нечего показать → 0 байт. Цена — десятки процессов на весь прогон независимо от числа писем (тест считает их обёртками в PATH); проект сессии `cur_project` считается один раз в `main`.
- **send/post**: `sync_hubs` всех (нужны свежие contacts и projects) → `parse_addr` → `check_contract` → `write_msg` → `hub_push` → своё сообщение сразу помечается прочитанным.
- **claim**: sync → проверка, что задача ещё на месте и это задача → `git mv` в `projects/<p>/<me>/` → push; при проигрыше гонки локальный коммит откатывается (`reset --hard @{u}`, только если он единственный) и печатается, кто успел.
- **done**: `git mv` в `<адрес>/done/`.

## Пакеты харнессов

Корень репозитория не принадлежит ни одному харнессу: всё, что специфично, лежит в
`harness/<имя>/`, а пользователь ставит пакет из отдельного репозитория, который собирается отсюда.
Так сделано потому, что Gemini и Codex теряют симлинки при установке, а Gemini ставится только из
корня репозитория (см. gotchas) — при общем репозитории корень доставался бы одному из харнессов.

| харнесс | исходник пакета | репозиторий пакета | манифест | хуки | как попадает клиент |
|---|---|---|---|---|---|
| Claude Code | `harness/claude-code/` | `claude-code-plugin` | `.claude-plugin/plugin.json`; маркетплейс `.claude-plugin/marketplace.json` → `./` | `hooks/hooks.json` (подхватывается сам), `${CLAUDE_PLUGIN_ROOT}` | `bin/` в PATH |
| Qwen Code | `harness/qwen-code/` | `qwen-code-plugin` | `.qwen-plugin/plugin.json`; маркетплейс `.qwen-plugin/marketplace.json` → `./` | `hooks/hooks.json` (подхватывается сам), `${QWEN_PLUGIN_ROOT}` | `bin/` в PATH |
| Kimi Code | `harness/kimi-code/` | `kimi-code-plugin` | `.kimi-plugin/plugin.json` | правила `hooks` в манифесте, `${KIMI_PLUGIN_ROOT}` | в PATH не попадает — путь говорит скилл |
| Codex CLI | `harness/codex/` | `codex-plugin` | `.codex-plugin/plugin.json`; маркетплейс `.agents/plugins/marketplace.json` → `./` | `hooks/hooks.json` (стандартный путь), `${PLUGIN_ROOT}` | в PATH не попадает — путь говорит скилл |
| Gemini CLI | `harness/gemini/` | `gemini-plugin` | `gemini-extension.json` | `hooks/hooks.json` (событие `BeforeAgent`, таймаут в мс), `${extensionPath}` | в PATH не попадает |
| Pi | `harness/pi/` | `pi-plugin` | `package.json`, секция `pi` (расширение `./xchg.ts`, скиллы `./skills`) | хуков нет, расширение `xchg.ts` | в PATH не попадает — `bin/xchg` рядом с расширением |

Харнессы без пакета настраивает `cmd_install` по `harness_info`: `H_STYLE` — как писать хуки
(`json` — файл настроек, правит jq; `yaml` — печатаем строки, YAML не трогаем; `scripts` — по
исполняемому файлу на событие; `extension` — симлинк на `harness/pi/xchg.ts` в
`~/.pi/agent/extensions/`), `H_FORMAT` — в каком поле харнесс ждёт ответ (`hook_print`:
`hookSpecificOutput.additionalContext`, `context` у Hermes, `contextModification` у Cline).
У Pi ни хуков, ни `H_FORMAT`: одно и то же расширение `harness/pi/xchg.ts` и в пакете, и симлинком
из клона само зовёт `xchg inbox --brief` (клиент — рядом с собой: `bin/xchg` в пакете,
`../../bin/xchg` в клоне) с `cwd` сессии: `--session` на первом ходу после `session_start`, потом
`--max-age 300`; пустой вывод или сбой — ничего не инжектит. `xchg install` не перетирает чужой
файл и чужой симлинк, и в статусе отличает свой симлинк от чужого.
Форму задаёт флаг `--hook-format`, «всё открытое» — событие `SessionStart`/`TaskStart`, флаг
`--session` или `is_first_turn` в JSON на stdin (Hermes: ответ хука старта сессии игнорируется).

Вложения — `att_put`/`att_get`: файл в хаб как коммит без родителей с одним файлом под
`refs/xchg/att/<хеш блоба>`, в письме строка `attachments: att:<хеш>/<имя> …`. Выкладка до записи
письма (`upload_all`, отказ хаба — ничего не отправлено), скачивание в `<клон>/.git/xchg-att/<хеш>/`.
`hub_sync` тянет только ветки, поэтому вложения не качаются, пока их не попросят. `forward` скачивает
файлы из исходного хаба и выкладывает в целевой.

Сборка — `tools/package.sh <харнесс> <каталог>`: кладёт файлы `harness/<имя>/` и настоящие копии
`bin/`, `skills/`, `hub/`, `LICENSE` плюс сгенерированный README. Публикация —
`tools/publish.sh <харнесс> <версия>`: перезаписывает репозиторий пакета целиком и ставит тот же тег;
запускает её `.github/workflows/release.yml` по тегу `v*` (секрет `PACKAGE_REPOS_TOKEN`).
После публикации пакетов тот же workflow создаёт релиз GitHub в `xchg-app/xchg`, текст — тело аннотированного тега (ченжлог). У репозиториев пакетов релизов нет: Gemini сначала пытается ставить ассет из последнего релиза.
Репозитории пакетов руками не правят — следующий релиз затрёт.

Общее для всех: `bin/xchg`, скиллы `skills/exchange` и `skills/xchg-setup` (настройка), обёртки
команды `/xchg:setup` — `harness/claude-code/commands/setup.md`, `harness/qwen-code/commands/setup.md`,
`harness/kimi-code/commands/setup.md` и `harness/gemini/commands/xchg/setup.toml`; в Pi скилл вызывается
как `/skill:xchg-setup`. Версия одна во всех шести манифестах (тест сверяет). Пакет Pi ставится `git clone` в
`~/.pi/agent/git/github.com/xchg-app/pi-plugin` — по этому пути клиент узнаёт `PLUGIN_MODE`.

Хуки Claude Code, Qwen Code, Kimi Code, Codex и Gemini зовут `xchg inbox --brief`. Клиент читает
`hook_event_name` из JSON на stdin
(`SessionStart` → всё открытое, любое другое → только новое) и отвечает
`{"hookSpecificOutput":{"hookEventName":…,"additionalContext":…}}` (`hook_print`, `json_str`); без JSON
на stdin — текстом. Нечего сказать — 0 байт.

`PLUGIN_MODE`: `$XCHG_ROOT` внутри `~/.claude/plugins/`, `~/.qwen/plugins/`, `~/.codex/plugins/`, `~/.gemini/extensions/`, `~/.kimi-code/plugins/` или каталогов пакетов `~/.pi/agent/`.
Тогда нет самообновления (обновляет харнесс), `install` только создаёт конфиг, `cmd_version` берёт
версию из манифеста. Отдельная установка (`install`) настраивает каждый найденный харнесс по таблице
`harness_info`: файл хуков, имена событий, единицы таймаута, каталог скиллов.

## Состояние на диске

- `~/.config/xchg/xchg.conf` — реестр хабов (не в git).
- `<клон>/.git/xchg-last-sync`, `xchg-unavail` — стампы синхронизации и недоступности.
- `<клон>/.git/xchg-read/<проект>--<адрес>` — прочитанные сообщения: список имён файлов, свой у каждого агента.
- `<клон>/.git/xchg-read/<проект>.baseline` — агент уже не новый: при его первом `inbox`/`wait` (`agent_baseline`) сообщения старше `XCHG_READ_GRACE` по префиксу имени помечены прочитанными, кроме своего адреса агента.
- `<клон>/.git/xchg-shown/<проект>` — имена писем, уже показанных агенту (хук, `inbox`, `wait`, свои отправки): `wait` будит только на остальные.
- `<клон>/.git/xchg-counted/<проект>` — имена писем чужих проектов, которые агенту только посчитали строкой «N more … in other projects» (`others_note`): хук не повторяет тот же счёт, а показанными они не считаются.
- `<клон>/.git/xchg-muted/<проект>` — имена писем, заглушённых этим агентом (`xchg mute`); `claim` снимает пометку.
- `<клон>/.git/xchg-contacts/<проект>` — книга контактов, какой её видел этот агент (`contacts_note`): нет файла — `inbox`/`hub add` печатают всю книгу, есть — только joined/left/changed; свою строку не считает. `who` обновляет снимок молча.
- `XCHG_HUBS` — `main` сразу после `load_conf` вызывает `drop_out_of_scope`: хабы вне списка уходят из массивов реестра в `HIDDEN_HUBS`, поэтому ни одна команда их не перебирает. Точки, где имя приходит мимо реестра: `need_hub` и `cmd_hub` (отказ `out_of_scope`), префикс адреса в `parse_addr`, `default` (молча игнорируется). Конфиг правится awk по файлу, а не из массивов, — скрытые хабы в нём остаются.
- `people/<логин>/projects.conf` в хабе — настройки человека: секции `[project <имя>]` с `repository` и `directory`. Говорит только о проектах своего хаба. Формат и правило поиска общие с memory-3layer, но свой файл каждая сторона держит в своём хабе и чужой не читает.
- `~/.config/xchg/projects.conf` — то же для репозиториев без origin, с `path` вместо `repository`; только на этой машине.
