# Basalt Hub

[![Release](https://github.com/Nero-Dark/basalt-hub/actions/workflows/release.yml/badge.svg)](https://github.com/Nero-Dark/basalt-hub/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![English](https://img.shields.io/badge/docs-English-lightgrey.svg)](README.md)

Десктопное приложение-оболочка для локального LLM-движка [Basalt](https://github.com/jesdga95/basalt).
Сценарий для простого пользователя: **скачал → нажал «Установить» → выбрал модель → общаешься в чате**. Всё остальное приложение делает само.

Приложение работает на **английском и русском** языках (по умолчанию английский) — переключатель в сайдбаре или в «Настройках».

## Скриншоты

| | |
|---|---|
| ![Установка](assets/screenshots/app-setup.png) | ![Модели](assets/screenshots/app-models.png) |
| **Установка движка в один клик** с проверкой GPU и диагностикой | **Каталог моделей** с живыми списками с Hugging Face и докачкой после обрыва |
| ![Чат](assets/screenshots/app-chat.png) | ![Помощь](assets/screenshots/app-help.png) |
| **Чат со стримингом**: диалоги, параметры, статистика токенов | **Встроенная помощь**: пошаговая инструкция прямо в приложении |

Ещё: [управление сервером](assets/screenshots/app-server.png) · в приложении есть вкладка «Помощь» (❓) с объяснением каждого шага простым языком.

## Установка

Скачайте установщик для своей системы из [релизов](https://github.com/Nero-Dark/basalt-hub/releases):

| Система | Файл | Примечание |
|---|---|---|
| Windows 10/11 x64 | `Basalt Hub-<версия>-win-x64-setup.exe` | установщик NSIS |
| Linux x64 (Debian/Ubuntu) | `Basalt Hub-<версия>-linux-amd64.deb` | `sudo dpkg -i …`; также есть `.AppImage` |

> Важно: сборок для macOS нет — сам движок Basalt работает только на GPU NVIDIA Blackwell (RTX 50-й серии), которых в маках не бывает. На неподходящих машинах приложение установится и запустится, но встроенная проверка готовности укажет на неподходящее железо.

## Возможности

- **Установка движка в один клик** — само скачивает последний релиз Basalt с GitHub, распаковывает, при необходимости ставит [uv](https://docs.astral.sh/uv/) и создаёт Python-окружение (`uv sync`). Есть проверка видеокарты (nvidia-smi) и встроенная проверка готовности (движок, Python-окружение, uv, GPU + драйвер R580+, cuBLAS 13, FFmpeg).
- **Каталог моделей** — 10 моделей Basalt (Qwen4-35B-A3B, Qwen3.8-Flash-Next, DeepSeek-V4.1-Flash, Gemma 4 и др.) с живыми списками упаковок `.basalt` с Hugging Face (размеры, рекомендуемая упаковка).
- **Скачивание с прогрессом** — скорость, остаток времени, отмена и **продолжение после обрыва** (Range-запросы, `.part`-файлы).
- **Включение модели в сервер** — алиас, KV-кэш (int8/fp16), максимальный контекст, режим vision (off/dynamic/GPU 0/cpu); конфиг `basalt_config.json` генерируется автоматически.
- **Авто-установка FFmpeg для видео** — при включении vision приложение проверяет общие библиотеки FFmpeg рядом с `basalt.exe` и при отсутствии скачивает их из релиза [BtbN FFmpeg Builds](https://github.com/BtbN/FFmpeg-Builds).
- **Управление сервером** — запуск/остановка `basalt serve`, индикатор состояния (запуск → загрузка модели → готов), журнал сервера, опция автозапуска и **встроенная веб-консоль Basalt** (вкладка «Консоль» — полный дашборд со скоростью декода/префилла, статистикой GPU и картой экспертов прямо в приложении).
- **Чат** — стриминг ответов через OpenAI-совместимый API с **рендерингом markdown** (заголовки, списки, блоки кода, таблицы), сворачиваемые блоки «размышления» (reasoning), список диалогов с сохранением, параметры (temperature, max tokens, reasoning effort), статистика токенов/сек, **вложения изображений** для vision-моделей (кнопка 📎, вставка из буфера, drag & drop).
- **Интеграции** — подключение локальных моделей к другим приложениям: кнопка «Применить к конфигу opencode» ( сама вписывает провайдера `basalt` в `~/.config/opencode/opencode.json`), плюс готовые сниппеты для Continue, Cline/Roo, SillyTavern, Open WebUI и любого OpenAI-совместимого клиента.
- **Английский / русский интерфейс** — переключатель в сайдбаре, по умолчанию английский.
- **Встроенная проверка обновлений** — при запуске приложение проверяет релизы этого репозитория на GitHub; при наличии новой версии предлагает обновление в один клик: само скачивает установщик, а при установке тихо останавливает движок, удаляет старую версию и ставит новую (Windows), после чего приложение запускается снова. Кнопка «Проверить обновления» есть в настройках.

## Требования к машине

- Windows 10 1903+ x64 / Linux x86-64 (или Arm64-платформы DGX Spark / RTX Spark)
- Видеокарта NVIDIA Blackwell (RTX 50-й серии, compute capability 12.x), драйвер R580+
- Для Windows: cuBLAS DLL из CUDA 13 (`cublas64_13.dll`, `cublasLt64_13.dll`) — их отсутствие покажет встроенная проверка готовности
- Дисковое место под модели: от ~14 GB (Gemma 12B) до сотен GB (DeepSeek)

## Запуск из исходников

```bash
npm install
npm run dev     # разработка: Vite + Electron с hot-reload
npm start       # продакшн-сборка и запуск
npm run dist    # установщики для текущей ОС (папка release/)
```

## Релизы

Релизы собираются автоматически GitHub Actions по тегу `v*` (файл `.github/workflows/release.yml`): матрица Windows / Linux, артефакты прикрепляются к GitHub Release. Чтобы выпустить версию:

```bash
npm version 0.2.0            # или вручную поменять version в package.json
git commit -am "v0.2.0" && git tag v0.2.0
git push && git push --tags  # workflow соберёт все три платформы
```

## Структура

```
electron/           # main-процесс Electron
  main.ts           # окно, IPC-роутинг
  preload.ts        # мост API для рендерера (contextBridge)
  lib/
    store.ts        # настройки приложения (userData/settings.json)
    catalog.ts      # каталог моделей Basalt (репо HF, упаковки)
    engine.ts       # установка движка, uv, проверка GPU
    checks.ts       # встроенные проверки готовности (драйвер, cuBLAS, FFmpeg)
    ffmpeg.ts       # поиск и авто-скачивание FFmpeg (сборки BtbN)
    models.ts       # скачивание .basalt-паков (прогресс, resume)
    server.ts       # basalt_config.json, lifecycle сервера, health
    chat.ts         # стриминг /v1/chat/completions (SSE)
    conversations.ts# история диалогов
src/                # рендерер (React)
  pages/            # Setup / Models / Chat / Server / Settings
```

## Как это работает

1. `engine:install` качает `basalt-vX.Y.Z-<platform>` из [релизов GitHub](https://github.com/jesdga95/basalt/releases), распаковывает в папку движка, ставит uv (если нет) и выполняет `uv sync`.
2. Скачивание моделей идёт напрямую с Hugging Face (`https://huggingface.co/<repo>/resolve/main/<file>.basalt`) в папку моделей.
3. «Включить в сервер» добавляет модель в `activatedModels`; при старте сервера приложение генерирует `basalt_config.json` (version 2) и запускает `basalt serve --config`.
4. Готовность определяется опросом `http://127.0.0.1:<port>/health` (503 = идёт загрузка модели).
5. Чат — стриминговый запрос к `/v1/chat/completions` с парсингом SSE; текст и reasoning стримятся в UI отдельными событиями IPC.

## Правовая информация

- **Basalt Hub — независимый проект.** Он не аффилирован с авторами движка [Basalt](https://github.com/jesdga95/basalt) и не одобрен ими. Название «Basalt» используется исключительно для описания совместимости; все товарные знаки, логотипы и бренды принадлежат их rightful owners.
- **Приложение не содержит код и модели движка.** Движок устанавливается на компьютер пользователя напрямую из официальных [релизов Basalt](https://github.com/jesdga95/basalt/releases), модели — напрямую с [Hugging Face](https://huggingface.co). Пользователь обязан соблюдать лицензию Basalt (MIT) и лицензии скачанных моделей (указаны на их страницах).
- **Все данные остаются на компьютере пользователя.** Приложение не отправляет ни запросы, ни файлы третьим лицам.
- Программное обеспечение предоставляется «как есть», без каких-либо гарантий (см. [LICENSE](LICENSE)).

## Замечания

- Basalt — сторонний проект со своей лицензией (MIT); это приложение — независимая оболочка, не аффилирована с авторами движка.
- Данные приложения (настройки, диалоги) хранятся в `%APPDATA%/basalt-ui` (Windows) / `~/.config/basalt-ui` (Linux).
