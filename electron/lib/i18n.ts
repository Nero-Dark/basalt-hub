import { loadSettings } from './store';

type Lang = 'ru' | 'en';

/** Main-process message dictionary: [en, ru]. */
const DICT: Record<string, [string, string]> = {
  'engine.checkPlatform': ['Checking platform…', 'Проверяю платформу…'],
  'engine.platformError': ['Unsupported platform: {0}/{1}', 'Неподдерживаемая платформа: {0}/{1}'],
  'engine.findRelease': ['Looking for the latest Basalt release on GitHub…', 'Ищу последний релиз Basalt на GitHub…'],
  'engine.found': ['Found {0}: {1}', 'Найден {0}: {1}'],
  'engine.noAsset': ['Release {0} has no archive for {1}', 'В релизе {0} нет архива для {1}'],
  'engine.downloadDetail': ['{0} — {1}/{2} GB · {3} MB/s', '{0} — {1} / {2} GB · {3} MB/s'],
  'engine.downloadDetailNoTotal': ['{0} — {1} GB · {2} MB/s', '{0} — {1} GB · {2} MB/s'],
  'engine.extract': ['Unpacking the archive…', 'Распаковываю архив…'],
  'engine.unpackError': [
    'Extraction produced no bin/basalt — check the archive contents',
    'Распаковка не дала bin/basalt — проверьте содержимое архива',
  ],
  'engine.checkUv': ['Checking uv (Python environment manager)…', 'Проверяю uv (менеджер Python-окружения)…'],
  'engine.uvMissing': ['uv not found — downloading it…', 'uv не найден — скачиваю его…'],
  'engine.uvNoAsset': ['No uv archive found for your platform', 'Не нашёл архив uv для вашей платформы'],
  'engine.uvDownload': ['uv {0} — {1} MB', 'uv {0} — {1} MB'],
  'engine.uvNotFound': ['Could not find the uv executable in the archive', 'Не нашёл исполняемый файл uv в архиве'],
  'engine.venv': [
    'Creating the Python environment (uv sync)… This may take a few minutes.',
    'Создаю Python-окружение (uv sync)… Это может занять несколько минут.',
  ],
  'engine.venvError': ['uv sync exited with code {0}', 'uv sync завершился с кодом {0}'],
  'engine.done': ['Basalt {0} installed to {1}', 'Basalt {0} установлен в {1}'],
  'engine.cancelled': ['Installation cancelled', 'Установка отменена'],
  'engine.alreadyRunning': ['Installation is already in progress', 'Установка уже идёт'],
  'engine.notInstalled': ['Engine is not installed', 'Движок не установлен'],
  'server.readyDetail': ['Server ready', 'Сервер готов'],
  'server.starting': ['Starting basalt serve…', 'Запускаю basalt serve…'],
  'server.lanKeyOn': [
    'LAN sharing on: the API (/v1/*) now requires a key — the app sends it automatically, the key is shown in the LAN card on this tab',
    'Открытие в локальную сеть включено: API (/v1/*) теперь требует ключ — приложение отправляет его само, ключ показан в карточке «Локальная сеть» на этой вкладке',
  ],

  // readiness checks
  'checks.engine': ['Engine: {0}', 'Движок: {0}'],
  'checks.venvOk': ['Python environment: ready', 'Python-окружение: готово'],
  'checks.venvFail': ['Python environment missing — run the install above (uv sync)', 'Python-окружение отсутствует — запустите установку выше (uv sync)'],
  'checks.uvOk': ['uv: found', 'uv: найден'],
  'checks.uvFail': ['uv not found — it will be downloaded during the install', 'uv не найден — скачается при установке'],
  'checks.noGpu': ['No NVIDIA GPU found (nvidia-smi unavailable)', 'Видеокарта NVIDIA не найдена (nvidia-smi недоступен)'],
  'checks.gpu': ['GPU: {0} · driver {1} — {2}', 'GPU: {0} · драйвер {1} — {2}'],
  'checks.driverOk': ['R580+ — OK', 'R580+ — ок'],
  'checks.driverOld': ['too old — R580+ required', 'старый — нужен R580+'],
  'checks.cublasOk': ['cuBLAS 13: found', 'cuBLAS 13: найден'],
  'checks.cublasFailWin': [
    'cuBLAS 13 DLLs missing (cublas64_13.dll, cublasLt64_13.dll) — install the CUDA 13 toolkit or put the DLLs beside basalt.exe',
    'Нет DLL cuBLAS 13 (cublas64_13.dll, cublasLt64_13.dll) — установите CUDA 13 toolkit или положите DLL рядом с basalt.exe',
  ],
  'checks.cublasFailLinux': [
    'cuBLAS 13 libraries missing (libcublas.so.13, libcublasLt.so.13) — install the CUDA 13 toolkit',
    'Нет библиотек cuBLAS 13 (libcublas.so.13, libcublasLt.so.13) — установите CUDA 13 toolkit',
  ],
  'checks.ffmpegOk': ['FFmpeg (video): found ({0})', 'FFmpeg (видео): найден ({0})'],
  'checks.ffmpegFail': [
    'FFmpeg missing — video will not work. Download it on the "Server" tab',
    'FFmpeg не найден — видео работать не будет. Скачайте его на вкладке «Сервер»',
  ],
  'checks.ffmpegSkip': ['FFmpeg (video): not needed — vision is off for all models', 'FFmpeg (видео): не нужен — vision выключен у всех моделей'],

  // ffmpeg download
  'ffmpeg.unsupported': [
    'Automatic FFmpeg download is Windows x64 only — install FFmpeg 6-9 with your package manager',
    'Автоскачивание FFmpeg доступно только на Windows x64 — установите FFmpeg 6-9 через пакетный менеджер',
  ],
  'ffmpeg.noAsset': ['No FFmpeg archive found in the latest BtbN release', 'Не нашёл архив FFmpeg в последнем релизе BtbN'],
  'ffmpeg.noDll': ['The FFmpeg archive contains no DLLs', 'В архиве FFmpeg нет DLL'],
  'ffmpeg.downloadDetail': ['FFmpeg — {0}%', 'FFmpeg — {0}%'],
  'ffmpeg.extract': ['Unpacking the archive…', 'Распаковываю архив…'],
  'ffmpeg.copying': ['Copying the DLLs beside basalt.exe…', 'Копирую DLL рядом с basalt.exe…'],
  'ffmpeg.done': ['FFmpeg installed to {0}', 'FFmpeg установлен в {0}'],
  'ffmpeg.alreadyRunning': ['The FFmpeg download is already in progress', 'Скачивание FFmpeg уже идёт'],
  'ffmpeg.linuxHint': [
    'Install the distribution FFmpeg runtime libraries (libavformat and siblings, releases 6-9)',
    'Установите рантайм-библиотеки FFmpeg дистрибутива (libavformat и соседние, релизы 6-9)',
  ],
  'server.noModels': [
    'No model selected. Open "Models" and enable one for the server.',
    'Не выбрана ни одна модель. Откройте «Модели» и включите нужную для сервера.',
  ],

  // engine benchmark
  'bench.engineDown': [
    'The engine is not running — start the server on the "Server" tab.',
    'Движок не запущен — запустите сервер на вкладке «Сервер».',
  ],
  'bench.busy': ['A benchmark is already running', 'Тест производительности уже выполняется'],
  'bench.noTokens': [
    'The engine returned no tokens — check the server log and try again.',
    'Движок не вернул ни одного токена — проверьте журнал сервера и попробуйте снова.',
  ],
  'server.loadingModel': ['Loading model…', 'Модель загружается…'],
  'server.exited': ['Process exited with code {0}', 'Процесс завершился с кодом {0}'],
  'chat.busy': ['Wait for the current response to finish', 'Дождитесь окончания текущего ответа'],
  'update.alreadyDownloading': ['The update download is already in progress', 'Обновление уже скачивается'],
  'update.installInProgress': ['The update is already being installed', 'Обновление уже устанавливается'],
  'update.notDownloadable': ['No in-app installer for this platform — use the download page', 'Для этой платформы нет встроенного установщика — используйте страницу загрузки'],
  'update.noDownload': ['The installer is not downloaded yet', 'Установщик ещё не скачан'],

  // tray
  'tray.show': ['Show Basalt Hub', 'Показать Basalt Hub'],
  'tray.quit': ['Quit', 'Выход'],
  'tray.startServer': ['Start server', 'Запустить сервер'],
  'tray.stopServer': ['Stop server', 'Остановить сервер'],
  'tray.serverStatus.stopped': ['Server: stopped', 'Сервер: остановлен'],
  'tray.serverStatus.starting': ['Server: starting…', 'Сервер: запускается…'],
  'tray.serverStatus.loading': ['Server: loading model…', 'Сервер: загружает модель…'],
  'tray.serverStatus.ready': ['Server: running', 'Сервер: работает'],
  'tray.serverStatus.error': ['Server: error', 'Сервер: ошибка'],

  // notifications
  'notify.downloadTitle': ['Basalt Hub', 'Basalt Hub'],
  'notify.downloadBody': ['Model download finished: {0}', 'Загрузка модели завершена: {0}'],
  'notify.genTitle': ['Basalt Hub', 'Basalt Hub'],
  'notify.genBody': ['The response is ready', 'Ответ готов'],

  // chat attachments (file reading)
  'files.pdfNoText': [
    'No text found in this PDF — it looks like a scanned image',
    'В этом PDF не нашлось текста — похоже, это скан',
  ],
  'files.binary': ['This file is not plain text', 'Это не текстовый файл'],
  'files.empty': ['The file is empty', 'Файл пустой'],
  'files.pdfError': ['Could not read the PDF: {0}', 'Не удалось прочитать PDF: {0}'],
  'files.readError': ['Could not read the file: {0}', 'Не удалось прочитать файл: {0}'],

  // model downloads
  'models.diskSpaceError': [
    'Not enough free disk space: the model needs about {0} GB, but only {1} GB is free ({2}). Free up some space and try again.',
    'Не хватает места на диске: модели нужно около {0} GB, а свободно только {1} GB ({2}). Освободите место и попробуйте снова.',
  ],

  // server
  'server.portBusy': [
    'Port {0} is already used by another program. Change the port in Settings, then start the server again.',
    'Порт {0} уже занят другой программой. Измените порт в настройках и запустите сервер снова.',
  ],
  'server.crashRestart': [
    'The engine exited unexpectedly — restarting automatically (attempt {0} of 3)',
    'Движок завершился неожиданно — перезапускаю автоматически (попытка {0} из 3)',
  ],
  'server.restarting': ['Restarting the engine…', 'Перезапускаю движок…'],

  // model download integrity
  'models.sizeMismatch': [
    'The downloaded file does not match the expected size ({0} MB instead of {1} MB) — it was removed; please retry the download.',
    'Загруженный файл не совпал по размеру с ожидаемым ({0} MB вместо {1} MB) — он удалён; попробуйте скачать заново.',
  ],

  // conversation title generation
  'chat.titleSystem': [
    'You generate short conversation titles. Reply with ONLY the title: 2 to 5 words, no quotes, no trailing punctuation, in the same language as the conversation.',
    'Генерируй короткие названия диалогов. Отвечай ТОЛЬКО названием: 2–5 слов, без кавычек и точки в конце, на языке диалога.',
  ],
  'chat.titleUser': [
    'Conversation start:\nUser: {0}\nAssistant: {1}',
    'Начало диалога:\nПользователь: {0}\nАссистент: {1}',
  ],
};

export function tMain(key: string, ...args: (string | number)[]): string {
  const entry = DICT[key];
  if (!entry) return key;
  const lang: Lang = loadSettings().language;
  let s = lang === 'en' ? entry[0] : entry[1];
  args.forEach((a, i) => {
    s = s.replace(`{${i}}`, String(a));
  });
  return s;
}
