import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ru';

/** [en, ru] */
type Entry = [string, string];

const D: Record<string, Entry> = {
  // app / nav
  'brand.sub': ['local AI', 'локальный ИИ'],
  'nav.setup': ['Setup', 'Установка'],
  'nav.models': ['Models', 'Модели'],
  'nav.chat': ['Chat', 'Чат'],
  'nav.server': ['Server', 'Сервер'],
  'nav.console': ['Console', 'Консоль'],
  'console.notReady': [
    'The Basalt web console is available when the server is running. Start the server on the "Server" tab first.',
    'Веб-консоль Basalt доступна, когда сервер запущен. Сначала запустите сервер на вкладке «Сервер».',
  ],
  'console.goServer': ['Go to the "Server" tab', 'Открыть вкладку «Сервер»'],
  'console.reload': ['Reload the console', 'Перезагрузить консоль'],
  'console.openExternal': ['Open in the external browser', 'Открыть во внешнем браузере'],
  'console.keyAuto': ['the API key is filled in automatically', 'API-ключ подставляется автоматически'],
  'nav.integrations': ['Integrations', 'Интеграции'],
  'nav.settings': ['Settings', 'Настройки'],
  'nav.help': ['Help', 'Помощь'],
  'status.stopped': ['Stopped', 'Остановлен'],
  'status.starting': ['Starting…', 'Запускается…'],
  'status.loading': ['Loading model…', 'Загрузка модели…'],
  'status.ready': ['Ready', 'Готов'],
  'status.error': ['Error', 'Ошибка'],
  'app.loading': ['Loading…', 'Загрузка…'],
  'lang.label': ['Language', 'Язык'],

  // setup
  'setup.title': ['Setup', 'Установка'],
  'setup.sub': [
    'Check your system and install the Basalt engine. Everything downloads automatically.',
    'Проверьте систему и установите движок Basalt. Всё скачается автоматически.',
  ],
  'setup.system': ['System check', 'Проверка системы'],
  'setup.checkingGpu': ['Checking the GPU…', 'Проверяю видеокарту…'],
  'setup.gpuRow': ['NVIDIA GPU', 'Видеокарта NVIDIA'],
  'setup.driver': ['driver', 'драйвер'],
  'setup.noGpu': [
    'No NVIDIA GPU found, or nvidia-smi is unavailable.',
    'Видеокарта NVIDIA не найдена или nvidia-smi недоступен.',
  ],
  'setup.noGpuDetail': [
    'Basalt runs on NVIDIA Blackwell GPUs (RTX 50 series). The driver must be R580 or newer.',
    'Basalt работает на GPU NVIDIA Blackwell (RTX 50-й серии). Драйвер должен быть R580 или новее.',
  ],
  'setup.engine': ['Basalt engine', 'Движок Basalt'],
  'setup.notInstalled': ['not installed', 'не установлен'],
  'setup.installed': ['installed', 'установлен'],
  'setup.pyEnv': ['Python environment', 'Python-окружение'],
  'setup.ready': ['ready', 'готово'],
  'setup.notCreated': ['not created (uv sync needed)', 'не создано (нужен uv sync)'],
  'setup.uv': ['uv', 'uv'],
  'setup.uvFound': ['found', 'найден'],
  'setup.uvMissing': ['not found', 'не найден'],
  'setup.installDesc': [
    'The latest Basalt release (~80 MB) is downloaded from GitHub, unpacked into the app folder, and a Python environment is created. This takes a few minutes.',
    'Скачается последний релиз с GitHub (~80 MB), распакуется в папку приложения, затем создаётся Python-окружение. Это займёт несколько минут.',
  ],
  'setup.installBtn': ['⬇ Install Basalt', '⬇ Установить Basalt'],
  'setup.reinstall': ['Reinstall / update', 'Переустановить / обновить'],
  'setup.doctor': ['🔍 Check readiness', '🔍 Проверить готовность'],
  'setup.checkRunning': ['Checking…', 'Проверяю…'],
  'setup.checkOk': ['Everything is ready', 'Всё готово'],
  'setup.checkProblems': ['Some checks failed — see the list below', 'Некоторые проверки не прошли — смотрите список'],
  'setup.openFolder': ['Open folder', 'Открыть папку'],
  'setup.next': ['Next: pick a model →', 'Далее: выбрать модель →'],
  'setup.running': ['Installing…', 'Идёт установка…'],
  'setup.showLog': ['Show log', 'Показать журнал'],
  'setup.hideLog': ['Hide log', 'Скрыть журнал'],
  'setup.cancelInstall': ['Cancel', 'Отменить'],
  'setup.done': ['Installed successfully', 'Установлено успешно'],
  'setup.failed': ['Error', 'Ошибка'],
  'setup.whatNext': ["What's next", 'Что дальше'],
  'setup.step1': ['Install the engine (button above).', 'Установите движок (кнопка выше).'],
  'setup.step2': [
    'Open "Models" and download one — Qwen4-35B-A3B is the easiest start.',
    'Откройте «Модели», скачайте одну — проще всего начать с Qwen4-35B-A3B.',
  ],
  'setup.step3': ['Enable the model for the server and start the server.', 'Включите модель для сервера и запустите сервер.'],
  'setup.step4': [
    'Chat in the "Chat" tab — everything is local, no data leaves your machine.',
    'Общайтесь в «Чате» — всё локально, данные никуда не уходят.',
  ],
  'setup.helpLink': ['❓ Full guide — the "Help" tab', '❓ Подробная инструкция — вкладка «Помощь»'],

  // models
  'models.title': ['Models', 'Модели'],
  'models.sub': [
    'Pick a model and a pack, download it, and enable it for the server. MoE models also work with limited VRAM — extra experts move to system RAM.',
    'Выберите модель и упаковку, скачайте и включите в сервер. MoE-модели могут работать и с нехваткой VRAM — лишние эксперты уходят в оперативную память.',
  ],
  'models.loadingCatalog': ['Loading the catalog from Hugging Face…', 'Загружаю каталог с Hugging Face…'],
  'models.catalogError': ['Failed to load the catalog', 'Не удалось загрузить каталог'],
  'models.catalogErrorHint': [
    'Check your internet connection and reload.',
    'Проверьте подключение к интернету и обновите страницу.',
  ],
  'models.inServer': ['in server: {0}', 'в сервере: {0}'],
  'models.downloaded': ['downloaded', 'скачана'],
  'models.recommended': ['recommended', 'рекомендуем'],
  'models.context': ['context {0}', 'контекст {0}'],
  'models.images': ['🖼 images', '🖼 картинки'],
  'models.video': ['🎬 video', '🎬 видео'],
  'models.download': ['⬇ Download ({0})', '⬇ Скачать ({0})'],
  'models.cancel': ['Cancel', 'Отменить'],
  'models.enable': ['▶ Enable in server', '▶ Включить в сервер'],
  'models.disable': ['Disable from server', 'Выключить из сервера'],
  'models.deleteFile': ['🗑 Delete file', '🗑 Удалить файл'],
  'models.confirmDelete': ['Delete the file {0} from disk?', 'Удалить файл {0} с диска?'],
  'models.downloadError': ['Download error: {0}', 'Ошибка скачивания: {0}'],
  'models.cancelled': ['cancelled', 'отменено'],
  'models.etaSec': ['~{0} s left', 'осталось ~{0} с'],
  'models.etaMin': ['~{0} min left', 'осталось ~{0} мин'],
  'models.etaHour': ['~{0} h left', 'осталось ~{0} ч'],
  'models.modalTitle': ['Enable {0} in the server', 'Включить {0} в сервер'],
  'models.aliasLabel': ['Model alias — the name shown in chat', 'Имя модели (алиас) — по нему она будет видна в чате'],
  'models.kvLabel': ['KV cache (context compression)', 'KV-кэш (сжатие контекста)'],
  'models.kvInt8': ['int8 — saves memory (recommended)', 'int8 — экономит память (рекомендуется)'],
  'models.kvFp16': ['fp16 — best quality', 'fp16 — максимальное качество'],
  'models.ctxLabel': ['Max context (tokens)', 'Максимальный контекст (токенов)'],
  'models.ctxLittle': ['{0} — little memory', '{0} — мало памяти'],
  'models.ctxMuch': ['{0} — lots of memory', '{0} — много памяти'],
  'models.aliasError': ['Enter a model alias', 'Введите имя (алиас) модели'],
  'models.enableBtn': ['Enable', 'Включить'],
  'models.visionLabel': ['Vision — images and video', 'Vision — картинки и видео'],
  'models.visionOff': ['off — no image input', 'off — без картинок'],
  'models.visionDynamic': ['dynamic — on the GPU inside the engine (recommended)', 'dynamic — на GPU внутри движка (рекомендуется)'],
  'models.visionGpu': ['GPU 0 — separate encoder process on the card', 'GPU 0 — отдельный энкодер на карте'],
  'models.visionCpu': ['cpu — slow, no VRAM cost', 'cpu — медленно, без затрат VRAM'],
  'models.visionHint': [
    'Only vision-capable models accept images. Video additionally needs FFmpeg — the app downloads it automatically when missing (progress on the "Server" tab).',
    'Картинки принимают только модели с поддержкой vision. Для видео дополнительно нужен FFmpeg — приложение скачает его автоматически, если его нет (прогресс на вкладке «Сервер»).',
  ],
  'models.visionNoSupport': [
    'This model does not accept image input — its vision setting stays off.',
    'Эта модель не принимает картинки — настройка vision останется выключенной.',
  ],
  'models.ffmpegStarting': [
    'FFmpeg was missing — it is downloading in the background now (watch the "Server" tab).',
    'FFmpeg не был найден — скачиваю его в фоне сейчас (следите за вкладкой «Сервер»).',
  ],

  // chat
  'chat.newChat': ['+ New chat', '+ Новый чат'],
  'chat.noConvs': ['No conversations yet', 'Диалогов пока нет'],
  'chat.params': ['Parameters', 'Параметры'],
  'chat.temperature': ['Temperature', 'Temperature'],
  'chat.maxTokens': ['Max tokens', 'Макс. токенов'],
  'chat.reasoning': ['Reasoning', 'Размышление'],
  'chat.reasonOff': ['off', 'выключено'],
  'chat.reasonLow': ['low', 'низкое'],
  'chat.reasonMedium': ['medium', 'среднее'],
  'chat.reasonHigh': ['high', 'высокое'],
  'chat.noModel': ['— no model selected —', '— модель не выбрана —'],
  'chat.serverNotReady': ['server not ready', 'сервер не готов'],
  'chat.setup': ['setup', 'установка'],
  'chat.empty': [
    'Write a message — the answer will appear here. Everything runs on your computer.',
    'Напишите сообщение — ответ появится здесь. Все вычисления идут на вашем компьютере.',
  ],
  'chat.placeholder': [
    'Write a message… (Enter to send, Shift+Enter for a new line)',
    'Напишите сообщение… (Enter — отправить, Shift+Enter — новая строка)',
  ],
  'chat.placeholderNoServer': ['Start the server first', 'Сначала запустите сервер'],
  'chat.stop': ['⬛ Stop', '⬛ Стоп'],
  'chat.typing': ['Typing…', 'Печатает…'],
  'chat.stats': ['{0} tokens · ~{1} tok/s', '{0} токенов · ~{1} ток/с'],
  'chat.thinking': ['💭 Reasoning ({0} chars)', '💭 Размышление ({0} симв.)'],
  'chat.noModelError': [
    'The server is not running or the model is missing. Open the "Server" tab and start the server.',
    'Сервер не запущен или модели нет в списке. Откройте вкладку «Сервер» и запустите сервер.',
  ],
  'chat.attachTitle': [
    'Attach images (vision models only) or files: txt, md, csv, json, log, pdf',
    'Прикрепить изображения (только vision-модели) или файлы: txt, md, csv, json, log, pdf',
  ],
  'chat.attachRemove': ['Remove', 'Убрать'],
  'chat.fileTooMany': ['Up to 3 files per message', 'Не больше 3 файлов в одном сообщении'],
  'chat.fileTooBig': ['"{0}" is too large — 50 MB max', '«{0}» слишком большой — максимум 50 MB'],
  'chat.fileUnsupported': [
    '"{0}" cannot be attached — supported: txt, md, csv, json, log, pdf and images',
    '«{0}» не прикрепить — поддерживаются txt, md, csv, json, log, pdf и изображения',
  ],
  'chat.fileReading': ['Reading files…', 'Читаю файлы…'],
  'chat.fileChars': ['{0} characters', '{0} символов'],
  'chat.fileTrimmed': ['trimmed to the first 30k characters', 'обрезан до первых 30k символов'],
  'chat.fileBlockNote': ['Attached file: {0}', 'Прикреплённый файл: {0}'],
  'chat.exportFiles': ['Attached files: {0}', 'Прикреплённые файлы: {0}'],

  // server
  'server.title': ['Server', 'Сервер'],
  'server.errCrash': ['The engine crashed {0} times in a row', 'Движок упал {0} раз подряд'],
  'server.errCrashDesc': [
    'Automatic restarts are paused so the app does not loop forever. Check the log below for the cause, fix it, and start the server again.',
    'Автоматические перезапуски приостановлены, чтобы приложение не зацикливалось. Посмотрите в лог ниже причину, устраните её и запустите сервер снова.',
  ],

  // engine crash banner (watchdog gave up)
  'crash.banner': ['The engine crashed {0} times in a row', 'Движок упал {0} раз подряд'],
  'crash.bannerDesc': [
    'Automatic restarts stopped. You can try starting it again or check the log.',
    'Автоматические перезапуски остановлены. Можно попробовать запустить движок снова или проверить лог.',
  ],
  'crash.restart': ['Restart engine', 'Перезапустить движок'],
  'crash.viewLogs': ['View logs', 'Открыть логи'],
  'server.sub': [
    'Basalt runs a local server with an OpenAI-compatible API on your computer.',
    'Basalt запускает локальный сервер с OpenAI-совместимым API на вашем компьютере.',
  ],
  'server.state': ['State', 'Состояние'],
  'server.start': ['▶ Start server', '▶ Запустить сервер'],
  'server.stop': ['⬛ Stop', '⬛ Остановить'],
  'server.openConsole': ['🌐 Open the Basalt web console', '🌐 Открыть веб-консоль Basalt'],
  'server.noModels': [
    'No model is enabled for the server — open the "Models" tab and enable at least one.',
    'Ни одна модель не включена в сервер — откройте вкладку «Модели» и включите хотя бы одну.',
  ],
  'server.inConfig': ['In config: {0}', 'В конфиге: {0}'],
  'server.log': ['Server log', 'Журнал сервера'],
  'server.clear': ['Clear', 'Очистить'],
  'server.logEmpty': [
    'The log is empty. Start the server — model loading logs will appear here.',
    'Журнал пуст. Запустите сервер — здесь появятся логи загрузки модели.',
  ],
  'server.ffmpegTitle': ['FFmpeg (video)', 'FFmpeg (видео)'],
  'server.ffmpegDesc': [
    'Video input needs the FFmpeg 6-9 shared libraries beside basalt.exe; image input does not. Enable vision on a model to need them.',
    'Для видео нужны общие библиотеки FFmpeg 6-9 рядом с basalt.exe; для картинок — нет. Они понадобятся, когда включите vision у модели.',
  ],
  'server.ffmpegFound': ['Found: {0}', 'Найден: {0}'],
  'server.ffmpegMissing': ['Not found — video will not work.', 'Не найден — видео работать не будет.'],
  'server.ffmpegInstall': ['⬇ Download FFmpeg (~90 MB)', '⬇ Скачать FFmpeg (~90 MB)'],
  'server.ffmpegInstalling': ['Downloading…', 'Скачиваю…'],
  'server.ffmpegDone': ['Installed successfully', 'Установлен успешно'],
  'server.ffmpegFailed': ['Error: {0}', 'Ошибка: {0}'],
  // LAN exposure
  'server.lanTitle': ['Local network', 'Локальная сеть'],
  'server.lanToggle': ['Share on the local network', 'Открывать в локальной сети'],
  'server.lanDesc': [
    'By default the server only listens on this computer (127.0.0.1). With this option on, other devices on your network — a phone, another PC — can connect too; the engine listens on all interfaces (0.0.0.0). The first time, Windows Firewall may ask for permission: click "Allow access". Only turn this on in networks you trust.',
    'По умолчанию сервер слушает только этот компьютер (127.0.0.1). С этой опцией подключиться смогут и другие устройства в вашей сети — телефон, другой ПК; движок слушает все сетевые интерфейсы (0.0.0.0). При первом запуске брандмауэр Windows может спросить разрешение: нажмите «Разрешить доступ». Включайте только в доверенных сетях.',
  ],
  'server.lanRestarting': [
    'Restarting the server to apply the change…',
    'Перезапускаю сервер, чтобы применить изменение…',
  ],
  'server.lanUrlsHint': [
    'Addresses for other devices on your network:',
    'Адреса для других устройств в вашей сети:',
  ],
  'server.lanNeedReady': [
    'The addresses will appear here once the server is ready.',
    'Адреса появятся здесь, когда сервер будет готов.',
  ],
  'server.lanKeyHint': ['API key for the server:', 'API-ключ сервера:'],
  'server.lanKeyShow': ['Show', 'Показать'],
  'server.lanKeyHide': ['Hide', 'Скрыть'],
  'server.lanKeyNew': ['New key', 'Новый ключ'],
  'server.lanKeyNote': [
    'Everything that calls the API (/v1/*) must send this key — phones, other PCs, and integrations on this computer (the snippets on the "Integrations" tab already include it). The embedded console receives the key automatically; if you open the console in an external browser, paste the key there once. After "New key" the old key stops working.',
    'Всё, что ходит в API (/v1/*), должно передавать этот ключ — телефоны, другие ПК и интеграции на этом компьютере (сниппеты на вкладке «Интеграции» уже содержат его). Встроенная консоль получает ключ автоматически; если откроешь консоль во внешнем браузере — вставишь ключ там один раз. После «Новый ключ» старый перестаёт действовать.',
  ],

  // engine benchmark
  'server.benchTitle': ['Benchmark', 'Тест скорости'],
  'server.benchDesc': [
    'Sends a fixed prompt to the local engine and measures how fast it answers: time to the first token and generation speed.',
    'Отправляет движку фиксированный запрос и измеряет скорость ответа: время до первого токена и скорость генерации.',
  ],
  'server.benchRun': ['⚡ Run benchmark', '⚡ Запустить тест'],
  'server.benchRunning': ['Running…', 'Выполняется…'],
  'server.benchSpeed': ['tokens per second', 'токенов в секунду'],
  'server.benchFirstToken': ['time to first token', 'время до первого токена'],
  'server.benchTokens': ['{0} tokens generated', 'сгенерировано токенов: {0}'],

  // settings
  'settings.title': ['Settings', 'Настройки'],
  'settings.sub': ['Folders, port and app behaviour.', 'Папки, порт и поведение приложения.'],
  'settings.folders': ['Folders', 'Папки'],
  'settings.engineDir': [
    'Basalt engine folder (executable, config, Python environment)',
    'Папка движка Basalt (исполняемый файл, конфиг, Python-окружение)',
  ],
  'settings.modelsDir': [
    'Models folder (.basalt files, tens of gigabytes — pick a disk with free space)',
    'Папка моделей (файлы .basalt, десятки гигабайт — выбирайте диск с запасом места)',
  ],
  'settings.serverSection': ['Server', 'Сервер'],
  'settings.port': ['Port (http://127.0.0.1:PORT)', 'Порт (http://127.0.0.1:ПОРТ)'],
  'settings.portNote': [
    'If the server is already running, change the port, then restart the server on the "Server" tab.',
    'Если сервер уже запущен, измените порт, затем перезапустите сервер на вкладке «Сервер».',
  ],
  'settings.save': ['Save', 'Сохранить'],
  'settings.saved': ['Saved', 'Сохранено'],
  'settings.portError': ['Invalid port', 'Некорректный порт'],
  'settings.maxRunning': ['Max parallel requests (1–64)', 'Параллельных запросов (1–64)'],
  'settings.maxRunningNote': [
    'How many requests the engine runs at once; the rest queue up. More parallel requests cost more GPU memory — batch sizes are fixed when the server starts. Applies after the next server restart.',
    'Сколько запросов движок выполняет одновременно, остальные ждут в очереди. Больше параллельных запросов — больше памяти на GPU: размеры батчей фиксируются при запуске сервера. Вступит в силу после следующего перезапуска сервера.',
  ],
  'settings.maxRunningError': [
    'Max parallel requests must be a whole number from 1 to 64',
    'Число параллельных запросов должно быть целым от 1 до 64',
  ],
  'settings.about': ['About the app', 'О приложении'],
  'settings.aboutText': [
    '<b>Basalt Hub</b> is an independent shell for the <a href="https://github.com/jesdga95/basalt">Basalt</a> local inference engine (MIT). The app is not affiliated with the engine authors; the name is used to describe compatibility. The engine and models are downloaded from official sources (GitHub, Hugging Face) and are subject to their licenses.<br/>The engine requires an NVIDIA Blackwell GPU (RTX 50 series) and driver R580+. All processing happens directly on your computer.',
    '<b>Basalt Hub</b> — независимая оболочка для движка локального вывода <a href="https://github.com/jesdga95/basalt">Basalt</a> (MIT). Приложение не аффилировано с авторами движка; название используется для описания совместимости. Движок и модели скачиваются с официальных источников (GitHub, Hugging Face) и подпадают под их лицензии.<br/>Движок требует видеокарту NVIDIA Blackwell (RTX 50-й серии) и драйвер R580+. Всё общение идёт напрямую с вашим компьютером.',
  ],

  // integrations
  'integrations.title': ['Integrations', 'Интеграции'],
  'integrations.sub': [
    'Connect your local Basalt models to other apps: opencode, Continue, Cline, SillyTavern and any OpenAI-compatible client.',
    'Подключите локальные модели Basalt к другим приложениям: opencode, Continue, Cline, SillyTavern и любому OpenAI-совместимому клиенту.',
  ],
  'integrations.server': ['Local server', 'Локальный сервер'],
  'integrations.copy': ['Copy', 'Копировать'],
  'integrations.modelsList': ['Models: {0}', 'Модели: {0}'],
  'integrations.lanNote': [
    'From other devices on your network (LAN sharing is on):',
    'С других устройств в вашей сети (открытие в локальную сеть включено):',
  ],
  'integrations.needServer': ['Start the server first — the apps connect to it while it is running.', 'Сначала запустите сервер — приложения подключаются к нему, пока он работает.'],
  'integrations.noModels': ['No model is enabled yet — open the "Models" tab and enable one.', 'Ни одна модель ещё не включена — откройте вкладку «Модели» и включите одну.'],
  'integrations.apply': ['Apply to opencode config', 'Применить к конфигу opencode'],
  'integrations.openConfig': ['Open config', 'Открыть конфиг'],
  'integrations.applyOk': ['Written to {0}. Restart opencode (or run /models) to see the local models.', 'Записано в {0}. Перезапустите opencode (или выполните /models), чтобы увидеть локальные модели.'],
  'integrations.opencodeDesc': [
    'Adds a "basalt" provider pointing at the local server. Existing keys in your opencode config are kept — only the provider.basalt entry is written.',
    'Добавляет провайдера «basalt», указывающий на локальный сервер. Остальные ключи вашего конфига opencode сохраняются — запись затрагивает только provider.basalt.',
  ],
  'integrations.opencodeUsage': [
    'In opencode, use the models: {0} (for example, set "model" in the config or pick it via /models).',
    'В opencode используйте модели: {0} (например, укажите «model» в конфиге или выберите через /models).',
  ],
  'integrations.continueDesc': [
    'Paste into ~/.continue/config.json (or via the Continue settings UI).',
    'Вставьте в ~/.continue/config.json (или через настройки Continue в UI).',
  ],
  'integrations.others': ['Other apps', 'Другие приложения'],
  'integrations.clineDesc': [
    'In Cline/Roo settings choose API Provider "OpenAI Compatible": Base URL {0}, API Key "basalt", Model "{1}".',
    'В настройках Cline/Roo выберите API Provider «OpenAI Compatible»: Base URL {0}, API Key «basalt», модель «{1}».',
  ],
  'integrations.sillyDesc': [
    'API: Chat Completion (OpenAI), Server URL: {0}, API Key: any string. Add the model alias manually in the model list.',
    'API: Chat Completion (OpenAI), Server URL: {0}, API Key: любая строка. Алиас модели добавьте вручную в списке моделей.',
  ],
  'integrations.genericDesc': [
    'Use the Base URL {0} and the model alias from the list above. The server also exposes /v1/models for automatic model discovery.',
    'Используйте Base URL {0} и алиас модели из списка выше. Сервер также отдаёт /v1/models для автоматического обнаружения моделей.',
  ],

  // help
  'help.title': ['How to use the app', 'Как пользоваться приложением'],
  'help.sub': [
    'A step-by-step guide for new users. All you need is four steps.',
    'Пошаговая инструкция для новых пользователей. Всё, что нужно — четыре шага.',
  ],
  'help.step1': ['Step 1. Install the engine', 'Шаг 1. Установите движок'],
  'help.step1Text': [
    'Open the <b>"Setup"</b> tab and click <b>"⬇ Install Basalt"</b>. The app downloads the latest engine release from GitHub, unpacks it and creates the Python environment. This takes a few minutes and only needs to be done once. After installing, click <b>"🔍 Check readiness"</b> — it verifies the GPU, driver (R580+), cuBLAS 13, the Python environment and FFmpeg, one line per item.',
    'Откройте вкладку <b>«Установка»</b> и нажмите <b>«⬇ Установить Basalt»</b>. Приложение само скачает последний релиз движка с GitHub, распакует его и создаст Python-окружение. Это занимает несколько минут и нужно сделать только один раз. После установки нажмите <b>«🔍 Проверить готовность»</b> — она проверит видеокарту, драйвер (R580+), cuBLAS 13, Python-окружение и FFmpeg, по одной строке на каждый пункт.',
  ],
  'help.step2': ['Step 2. Download a model', 'Шаг 2. Скачайте модель'],
  'help.step2Text': [
    'Open the <b>"Models"</b> tab. <b>Qwen4-35B-A3B</b> with the NVFP4 pack (marked "recommended", ~32 GB) is the best start — it works well even on 12–16 GB GPUs. Select a pack with the radio button and click <b>"⬇ Download"</b>. Downloads come straight from Hugging Face; if the connection drops you can cancel and resume later — the file continues from the same place.',
    'Откройте вкладку <b>«Модели»</b>. Для начала лучше всего подойдёт <b>Qwen4-35B-A3B</b> с упаковкой NVFP4 (помечена «рекомендуем», ~32 GB) — она хорошо работает даже на видеокартах 12–16 GB. Выберите упаковку точкой и нажмите <b>«⬇ Скачать»</b>. Скачивание идёт прямо с Hugging Face; при обрыве связи можно прервать и продолжить позже — файл докачается с того же места.',
  ],
  'help.step3': ['Step 3. Enable the model and start the server', 'Шаг 3. Включите модель и запустите сервер'],
  'help.step3Text': [
    'On the downloaded model click <b>"▶ Enable in server"</b> and confirm (alias, int8 KV cache and 8192 context — the defaults suit almost everyone). Then open the <b>"Server"</b> tab and click <b>"▶ Start server"</b>. The engine loads the model — this takes from tens of seconds to a couple of minutes (depends on your disk and VRAM). The indicator at the bottom left shows when the server is "Ready".',
    'У скачанной модели нажмите <b>«▶ Включить в сервер»</b> и подтвердите (алиас, KV-кэш int8 и контекст 8192 — значения по умолчанию подходят почти всем). Затем откройте вкладку <b>«Сервер»</b> и нажмите <b>«▶ Запустить сервер»</b>. Движок загрузит модель — это займёт от десятков секунд до пары минут (зависит от диска и видеопамяти). Индикатор внизу слева покажет, когда сервер станет «Готов».',
  ],
  'help.step4': ['Step 4. Chat', 'Шаг 4. Общайтесь'],
  'help.step4Text': [
    'Open the <b>"Chat"</b> tab, pick the model in the top list and write messages. Enter sends, Shift+Enter makes a new line. The "Parameters" button opens settings: temperature (creativity), max tokens (answer length) and "reasoning" (the model thinks before answering — slower but more accurate on hard tasks). All conversations are kept in the list on the left.',
    'Откройте вкладку <b>«Чат»</b>, выберите модель в списке сверху и пишите сообщения. Enter — отправить, Shift+Enter — новая строка. Кнопка «Параметры» открывает настройки: temperature (креативность), максимум токенов (длина ответа) и «размышление» (модель думает перед ответом — медленнее, но точнее на сложных задачах). Все диалоги сохраняются в списке слева.',
  ],
  'help.faq': ['Frequently asked questions', 'Частые вопросы и решения'],
  'help.faq1': ['The server does not start / stays on "Loading model…" for a long time', 'Сервер не запускается / долго «Загрузка модели…»'],
  'help.faq1Text': [
    'Open the "Server" tab and look at the log — it shows what is happening. Often it helps to just wait for the loading to finish (a big model on a slow disk takes minutes), and to check free disk space and memory. Run "🔍 Check readiness" on the "Setup" tab — it names the missing pieces.',
    'Откройте вкладку «Сервер» и посмотрите журнал — там видно, что происходит. Часто помогает: дождаться окончания загрузки (большая модель на медленном диске грузится минутами), проверить свободное место на диске и память. Запустите «🔍 Проверить готовность» на вкладке «Установка» — она назовёт недостающие компоненты.',
  ],
  'help.faq2': ['Not enough video memory', 'Мало видеопамяти'],
  'help.faq2Text': [
    'MoE models (marked "MoE", e.g. Qwen4-35B-A3B) work even with limited VRAM: experts that do not fit into video memory automatically move to system RAM. It is slower, but everything works. You can also lower "max context" when enabling the model for the server.',
    'MoE-модели (помечены значком «MoE», например Qwen4-35B-A3B) работают и при нехватке VRAM: эксперты, которые не влезли в видеопамять, автоматически уходят в оперативку. Скорость при этом ниже, но всё работает. Также уменьшите «максимальный контекст» при включении модели в сервер.',
  ],
  'help.faq3': ['Windows shows "SmartScreen" warning', 'Windows показывает «SmartScreen недоступен»'],
  'help.faq3Text': [
    'The installer has no paid code signing certificate — that is normal for most independent open-source software. Click "More info" → "Run anyway".',
    'У установщика нет платной цифровой подписи — так у большинства независимых open-source программ. Нажмите «Подробнее» → «Выполнить в любом случае».',
  ],
  'help.faq4': ['Where are the files stored?', 'Где хранятся файлы?'],
  'help.faq4Text': [
    'The engine and models live in folders you can change on the "Settings" tab (by default inside the app folder). Models take from 14 GB to hundreds of GB — pick a disk with free space. A model can be removed with the "🗑 Delete file" button on the "Models" tab.',
    'Движок и модели — в папках, которые можно изменить на вкладке «Настройки» (по умолчанию внутри папки приложения). Модели занимают от 14 GB до сотен GB — выбирайте диск с запасом. Удалить модель можно кнопкой «🗑 Удалить файл» на вкладке «Модели».',
  ],
  'help.faqVision': ['Sending images and video to the model', 'Как отправлять модели картинки и видео'],
  'help.faqVisionText': [
    'When enabling a model on the "Models" tab, choose a <b>Vision</b> mode (dynamic, GPU 0 or cpu). Only vision-capable models accept image input. Video additionally needs the FFmpeg libraries — when vision is enabled, the app checks for them and downloads them automatically if missing (progress is shown on the "Server" tab, "FFmpeg (video)" card).',
    'При включении модели на вкладке «Модели» выберите режим <b>Vision</b> (dynamic, GPU 0 или cpu). Картинки принимают только модели с поддержкой vision. Для видео дополнительно нужны библиотеки FFmpeg — при включении vision приложение проверит их и скачает автоматически, если их нет (прогресс виден на вкладке «Сервер», карточка «FFmpeg (видео)»).',
  ],
  'help.faq5': ['Can other programs use this server?', 'Можно ли использовать другие программы с этим сервером?'],
  'help.faq5Text': [
    'Yes. The server speaks the OpenAI API: any client (including the Basalt web console — the "🌐 Open web console" button on the "Server" tab) can connect to http://127.0.0.1:8080. If you turned on "Share on the local network" on the "Server" tab, other devices connect to http://<this-PC\'s LAN IP>:8080 instead.',
    'Да. Сервер говорит на языке OpenAI API: любой клиент (в том числе веб-консоль самого Basalt — кнопка «🌐 Открыть веб-консоль» на вкладке «Сервер») может подключаться к http://127.0.0.1:8080. Если на вкладке «Сервер» включено «Открывать в локальной сети», другие устройства подключаются по адресу http://IP-адрес-этого-ПК:8080.',
  ],
  'help.privacy': ['Privacy', 'Приватность'],
  'help.privacyText': [
    'All computation happens on your computer. Messages, files and chat history are never sent anywhere — the internet is only needed to download the engine and models.',
    'Все вычисления идут на вашем компьютере. Сообщения, файлы и история диалогов никуда не отправляются — интернет нужен только при скачивании движка и моделей.',
  ],

  // app updates
  'update.title': ['Update available', 'Доступно обновление'],
  'update.desc': ['Version {0} is out — you have {1}.', 'Вышла версия {0} — у вас {1}.'],
  'update.button': ['⬇ Update', '⬇ Обновить'],
  'update.downloading': ['Downloading {0}%…', 'Скачиваю {0}%…'],
  'update.install': ['Install and restart', 'Установить и перезапустить'],
  'update.confirmInstall': [
    'The app will close and the installer window will open — just follow its steps. If Windows shows a security warning, click "More info" → "Run anyway". Your settings and conversations are kept.\n\nContinue?',
    'Приложение закроется и откроется окно установщика — просто следуй его шагам. Если Windows покажет предупреждение безопасности, нажми «Подробнее» → «Выполнить в любом случае». Настройки и диалоги сохранятся.\n\nПродолжить?',
  ],
  'update.later': ['Later', 'Позже'],
  'update.failed': ['Update error: {0}', 'Ошибка обновления: {0}'],
  'update.check': ['Check for updates', 'Проверить обновления'],
  'update.checking': ['Checking…', 'Проверяю…'],
  'update.upToDate': ['You are up to date (v{0}).', 'Обновления не нужны — у вас последняя версия (v{0}).'],
  'update.newer': ['Version {0} is available!', 'Доступна версия {0}!'],
  'update.checkFailed': ['Could not check for updates: {0}', 'Не удалось проверить обновления: {0}'],
  'update.flowHint': [
    'The app will close itself and the installer window will open — follow its steps to finish. Your settings and conversations are kept.',
    'Приложение само закроется и откроется окно установщика — просто следуй его шагам. Настройки и диалоги сохранятся.',
  ],

  // engine update banner (a newer Basalt engine release exists)
  'engineUpdate.avail': ['Basalt engine v{0} is available — you have v{1}.', 'Доступен движок Basalt v{0} — у вас v{1}.'],
  'engineUpdate.btn': ['⬇ Update engine', '⬇ Обновить движок'],
  'engineUpdate.updating': ['Updating engine…', 'Обновляю движок…'],
  'engineUpdate.failed': ['Update failed: {0}', 'Не удалось обновить: {0}'],
  'engineUpdate.retry': ['Retry', 'Повторить'],
  'engineUpdate.cancel': ['Cancel', 'Отменить'],
  'engineUpdate.later': ['Later', 'Позже'],

  // "what's new" modal (shown after the app itself was updated)
  'whatsnew.title': ["What's new", 'Что нового'],
  'whatsnew.loading': ['Loading release notes…', 'Загружаю заметки к релизу…'],
  'whatsnew.gotIt': ['Got it', 'Понятно'],

  // chat: conversation list (search, pin, rename, export)
  'chat.searchConvs': ['Search conversations…', 'Поиск по диалогам…'],
  'chat.noSearchResults': ['Nothing found', 'Ничего не найдено'],
  'chat.pin': ['Pin conversation', 'Закрепить диалог'],
  'chat.unpin': ['Unpin conversation', 'Открепить диалог'],
  'chat.rename': ['Rename', 'Переименовать'],
  'chat.renamePrompt': ['New conversation title:', 'Новое название диалога:'],
  'chat.exportMd': ['Export as Markdown', 'Экспорт в Markdown'],
  'chat.exportJson': ['Export as JSON', 'Экспорт в JSON'],
  'chat.exportTitle': ['Export conversation', 'Экспорт диалога'],
  'chat.exported': ['Saved to {0}', 'Сохранено в {0}'],
  'chat.exportImages': ['{0} image(s) attached', 'Прикреплено изображений: {0}'],
  'chat.roleYou': ['You', 'Вы'],
  'chat.roleModel': ['Model', 'Модель'],

  // chat: message actions
  'chat.regenerate': ['Regenerate', 'Заново'],
  'chat.regenerateTitle': ['Send this question again', 'Отправить этот вопрос заново'],
  'chat.edit': ['Edit', 'Редактировать'],
  'chat.editTitle': ['Edit and resend', 'Редактировать и отправить заново'],
  'chat.copy': ['Copy', 'Копировать'],
  'chat.copyTitle': ['Copy the message text', 'Копировать текст сообщения'],
  'chat.copied': ['Copied!', 'Скопировано!'],
  'chat.showOlder': ['Show {0} older messages', 'Показать ещё {0}'],
  'chat.saveEdit': ['Save & resend', 'Сохранить и отправить'],
  'chat.cancelEdit': ['Cancel', 'Отмена'],

  // chat: system prompt
  'chat.promptBtn': ['Prompt', 'Промпт'],
  'chat.promptTitle': ['System prompt — sets the model behaviour in this conversation', 'Системный промпт — задаёт поведение модели в этом диалоге'],
  'chat.promptPlaceholder': [
    'Describe the role or rules for the model… (applies to every message in this conversation)',
    'Опишите роль или правила для модели… (применяется к каждому сообщению в этом диалоге)',
  ],
  'chat.presetNone': ['— none —', '— без промпта —'],
  'chat.presetCustom': ['custom', 'свой'],
  'chat.presetCoderShort': ['Programmer', 'Программист'],
  'chat.presetTranslatorShort': ['Translator', 'Переводчик'],
  'chat.presetEli5Short': ['Explain simply', 'Объясни просто'],
  'chat.presetCoder': [
    'You are an experienced software engineer. Answer concisely and precisely; use fenced code blocks with the language tag; mention pitfalls and alternatives where relevant.',
    'Ты — опытный инженер-программист. Отвечай кратко и точно; используй блоки кода с указанием языка; упоминай подводные камни и альтернативы, если это уместно.',
  ],
  'chat.presetTranslator': [
    'You are a professional translator. Translate faithfully, preserving tone, terminology and formatting. Offer alternatives when wording is ambiguous.',
    'Ты — профессиональный переводчик. Переводи точно, сохраняя тон, терминологию и форматирование. Предлагай варианты при двусмысленности.',
  ],
  'chat.presetEli5': [
    'Explain like the reader is five years old: simple words, short sentences, vivid analogies. No jargon without explanation.',
    'Объясняй как пятилетнему: простые слова, короткие предложения, живые аналогии. Без жаргона без пояснений.',
  ],

  // chat: saved prompt presets
  'chat.promptsBtnTitle': [
    'Saved prompts — activate one as the system prompt for every chat',
    'Сохранённые промпты — активировать как системный промпт для всех чатов',
  ],
  'chat.promptsTitle': ['Saved prompts', 'Сохранённые промпты'],
  'chat.promptsAdd': ['+ New', '+ Новый'],
  'chat.promptsClose': ['Close', 'Закрыть'],
  'chat.promptsEmpty': [
    'No saved prompts yet. Add one — it will be one click away in every chat.',
    'Сохранённых промптов пока нет. Добавьте — он будет под рукой в каждом чате.',
  ],
  'chat.promptsActivate': [
    'Click to use as the system prompt (click again to deactivate)',
    'Нажмите, чтобы использовать как системный промпт (ещё раз — чтобы выключить)',
  ],
  'chat.promptsOverride': [
    'The active saved prompt takes precedence over the per-conversation system prompt.',
    'Активный сохранённый промпт важнее системного промпта диалога.',
  ],
  'chat.promptsNamePh': ['Name (e.g. "Programmer")', 'Название (например, «Программист»)'],
  'chat.promptsTextPh': ['Prompt text…', 'Текст промпта…'],
  'chat.promptsSave': ['Save', 'Сохранить'],

  // chat: context meter
  'chat.ctxUsed': ['~{0} / {1} tokens ({2}%)', '~{0} / {1} токенов ({2}%)'],
  'chat.ctxUsedExact': ['{0} / {1} tokens ({2}%)', '{0} / {1} токенов ({2}%)'],
  'chat.ctxHint': [
    'Context usage of this conversation. Before the first answer it is estimated (~4 characters per token); afterwards it shows the engine\'s own token count for the last request. When it approaches the limit, start a new chat or raise the max context when enabling the model.',
    'Заполнение контекста этого диалога. До первого ответа — оценка (~4 символа на токен); после — число токенов последнего запроса, которое посчитал движок. Когда приближается к лимиту — начните новый диалог или увеличьте контекст при включении модели.',
  ],

  // setup wizard
  'setup.wstep1': ['System', 'Система'],
  'setup.wstep2': ['Engine', 'Движок'],
  'setup.wstep3': ['Readiness', 'Готовность'],
  'setup.wstep4': ['Model', 'Модель'],
  'setup.back': ['← Back', '← Назад'],
  'setup.nextStep': ['Next →', 'Далее →'],
  'setup.foldersTitle': ['Folders', 'Папки'],
  'setup.foldersDesc': [
    'Where the engine and models are stored. Models are huge — pick a disk with plenty of free space.',
    'Где хранятся движок и модели. Модели огромные — выбирайте диск с большим запасом места.',
  ],
  'setup.change': ['Change…', 'Изменить…'],
  'setup.engineUpdateAvail': [
    'Engine update available: v{0} (you have v{1}).',
    'Доступно обновление движка: v{0} (у вас v{1}).',
  ],
  'setup.engineUpdateBtn': ['⬇ Update engine', '⬇ Обновить движок'],
  'setup.stepReadyDesc': [
    'Run the readiness check — it verifies the GPU, driver (R580+), cuBLAS 13, the Python environment and FFmpeg.',
    'Запустите проверку готовности — она проверит GPU, драйвер (R580+), cuBLAS 13, Python-окружение и FFmpeg.',
  ],
  'setup.stepModelDesc': [
    'The engine is installed. Now download a model and start the server.',
    'Движок установлен. Теперь скачайте модель и запустите сервер.',
  ],
  'setup.goModelsBtn': ['📦 Go to models', '📦 К моделям'],

  // server error diagnostics
  'server.errPortBusy': ['The port is busy', 'Порт занят'],
  'server.errPortBusyDesc': [
    'Another program is using port {0}. Change the port in settings, then start the server again.',
    'Другая программа использует порт {0}. Измените порт в настройках и запустите сервер снова.',
  ],
  'server.errGpu': ['GPU or driver problem', 'Проблема с GPU или драйвером'],
  'server.errGpuDesc': [
    'Basalt needs an NVIDIA Blackwell GPU (RTX 50 series) and driver R580+. Run the readiness check and update the driver if needed.',
    'Basalt требует GPU NVIDIA Blackwell (RTX 50-й серии) и драйвер R580+. Запустите проверку готовности и обновите драйвер, если нужно.',
  ],
  'server.errModel': ['Model problem', 'Проблема с моделью'],
  'server.errModelDesc': [
    'The configured model file is missing or unreadable. Check it on the "Models" tab.',
    'Файл настроенной модели отсутствует или не читается. Проверьте его на вкладке «Модели».',
  ],
  'server.errGeneric': ['The engine exited with an error', 'Движок завершился с ошибкой'],
  'server.errGenericDesc': [
    'Look at the log below for details, or copy the error and ask for help.',
    'Посмотрите журнал ниже или скопируйте ошибку и обратитесь за помощью.',
  ],
  'server.goSettings': ['Open settings', 'Открыть настройки'],
  'server.goModels': ['Open models', 'Открыть модели'],
  'server.goSetup': ['Run readiness check', 'Проверить готовность'],
  'server.nvidiaDrivers': ['NVIDIA drivers ↗', 'Драйверы NVIDIA ↗'],
  'server.copyError': ['Copy error', 'Скопировать ошибку'],
  'server.startFailed': ['Could not start: {0}', 'Не удалось запустить: {0}'],
  'server.saveLog': ['💾 Save the log', '💾 Сохранить журнал'],

  // sidebar live metrics
  'metrics.hint': [
    'Live engine metrics (sampled every few seconds): decode speed, GPU memory, utilization and temperature.',
    'Живые метрики движка (обновляются каждые несколько секунд): скорость декода, память GPU, загрузка и температура.',
  ],
  'metrics.speed': ['speed', 'скорость'],

  // settings: behaviour
  'settings.behaviour': ['App behaviour', 'Поведение приложения'],
  'settings.autostartServer': [
    'Start the server when the app opens',
    'Запускать сервер при открытии приложения',
  ],
  'settings.minimizeTray': [
    'Minimize to the tray when the window is closed',
    'Сворачивать в трей при закрытии окна',
  ],
  'settings.autostartApp': [
    'Start the app at system startup',
    'Запускать приложение при старте системы',
  ],
  'settings.trayHint': [
    'The app keeps running in the background — the server stays up. Left-click the tray icon to show the window.',
    'Приложение продолжает работать в фоне — сервер остаётся запущен. Клик по иконке в трее покажет окно.',
  ],
};

interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  syncLang: (l: Lang) => void;
  t: (key: string, ...args: (string | number)[]) => string;
}

const LangContext = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      window.basalt?.saveSettings({ language: l });
    } catch {
      /* not in electron (tests) */
    }
  }, []);

  /** Sync language from stored settings once after load (without re-saving). */
  const syncLang = useCallback((l: Lang) => {
    setLangState(l);
  }, []);

  const t = useCallback(
    (key: string, ...args: (string | number)[]): string => {
      const entry = D[key];
      if (!entry) return key;
      let s = lang === 'en' ? entry[0] : entry[1];
      args.forEach((a, i) => {
        s = s.replace(`{${i}}`, String(a));
      });
      return s;
    },
    [lang],
  );

  return <LangContext.Provider value={{ lang, setLang, syncLang, t }}>{children}</LangContext.Provider>;
}

export function useI18n(): Ctx {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useI18n outside provider');
  return ctx;
}

export function useT() {
  return useI18n().t;
}
