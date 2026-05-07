# AI Review Helper for VS Code

Этот экстеншен помогает подготовить промпт для Code Review с помощью LLM (ChatGPT, Claude, etc).

## Desktop MVP

В репозитории также есть IDE-независимое desktop-приложение на Tauri 2:

```bash
npm install
npm run desktop:dev
npm run desktop:frontend:build
npm run core:test
```

Desktop MVP умеет открыть Git-репозиторий по пути, выбрать base/compare ветки и опциональные коммиты, переключить режим `base...compare` / exact diff, выбрать файлы из diff или project list, открыть patch выбранного diff-файла и скопировать review prompt.

## Как пользоваться

1. Откройте проект с Git репозиторием в VS Code.
2. Кликните на иконку **AI Review** (робот) в боковой панели (Activity Bar).
3. **Source Branch**: выберите вашу ветку с фичей.
4. **Target Branch**: выберите ветку, куда будете вливать (main/master).
5. Нажмите **Load Changes**.
6. В списке файлов:
    *   Клик по названию -> откроет Diff Viewer (сравнение изменений).
    *   Чекбокс -> включает/выключает файл из промпта.
7. Отредактируйте **Prompt Instruction** если нужно.
8. Нажмите **Copy Prompt to Clipboard**.
9. Вставьте скопированный текст в чат с LLM.

## Требования
* Установленный Git в системе.
* Папка проекта должна быть Git репозиторием.

## Команды для разработки
* `npm install` — установить зависимости.
* `npm run compile` — проверить сборку VS Code extension и скомпилировать в `out/`.
* `npm test` — запустить TypeScript unit tests для extension (используются временные Git-репозитории).
* `npm run core:test` — запустить Rust tests для shared core и Tauri backend.
* `npm run desktop:frontend:build` — проверить React/Vite frontend.
* `npm run desktop:build` — собрать Tauri desktop app bundle.
* Для ручной проверки UI: в VS Code выберите **Run → Start Debugging** чтобы открыть Extension Development Host и протестировать панели AI Review.
