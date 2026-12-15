# Basalt Hub

Десктопное приложение-оболочка для локального LLM-движка [Basalt](https://github.com/jesdga95/basalt).
Сценарий для простого пользователя: **скачал → нажал «Установить» → выбрал модель → общаешься в чате**. Всё остальное приложение делает само.

![стек](https://img.shields.io/badge/stack-Electron%20%2B%20React%20%2B%20TypeScript-blue)

## Возможности

- **Установка движка в один клик** — само скачивает последний релиз Basalt с GitHub, распаковывает, при необходимости ставит [uv](https://docs.astral.sh/uv/) и создаёт Python-окружение (`uv sync`). Есть проверка видеокарты (nvidia-smi) и запуск `basalt doctor`.
- **Каталог моделей** — 10 моделей Basalt (Qwen4-35B-A3B, Qwen3.8-Flash-Next, DeepSeek-V4.1-Flash, Gemma 4 и др.) с реальными списками упаковок `.basalt` с Hugging Face (размеры, рекомендуемая упаковка).
- **Скачивание с прогрессом** — скорость, остаток времени, отмена и **продолжение после обрыва** (Range-запросы, `.part`-файлы).
- **Включение модели в сервер** — алиас, KV-кэш (int8/fp16), максимальный контекст; конфиг `basalt_config.json` генерируется автоматически.
- **Управление сервером** — запуск/остановка `basalt serve`, индикатор состояния (запуск → загрузка модели → готов), журнал сервера, опция автозапуска, кнопка «Открыть веб-консоль Basalt».
- **Чат** — стриминг ответов через OpenAI-совместимый API, блок «размышления» (reasoning), список диалогов с сохранением, параметры (temperature, max tokens, reasoning effort), статистика токенов/сек.

## Требования к машине

- Windows 10 1903+ x64 / Linux x86-64 (или Arm64-платформы DGX Spark / RTX Spark)
- Видеокарта NVIDIA Blackwell (RTX 50-й серии, compute capability 12.x), драйвер R580+
- Для Windows: cuBLAS DLL из CUDA 13 (`cublas64_13.dll`, `cublasLt64_13.dll`) — их отсутствие покажет `basalt doctor`
- Дисковое место под модели: от ~14 GB (Gemma 12B) до сотен GB (DeepSeek)

## Запуск из исходников

```bash
npm install
npm run dev     # разработка: Vite + Electron с hot-reload
npm start       # продакшн-сборка и запуск
```

## Структура

```
electron/           # main-процесс Electron
  main.ts           # окно, IPC-роутинг
  preload.ts        # мост API для рендерера (contextBridge)
  lib/
    store.ts        # настройки приложения (userData/settings.json)
    catalog.ts      # каталог моделей Basalt (репо HF, упаковки)
    engine.ts       # установка движка, uv, doctor, проверка GPU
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

## Замечания

- Basalt — сторонний проект со своей лицензией (MIT); это приложение — независимая оболочка, не аффилирована с авторами движка.
- Данные приложения (настройки, диалоги) хранятся в `%APPDATA%/basalt-ui`.
