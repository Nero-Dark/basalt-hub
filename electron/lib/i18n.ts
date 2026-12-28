import { loadSettings } from './store';

type Lang = 'ru' | 'en' | 'es' | 'zh';

/** Main-process message dictionary: [en, ru, es, zh]. */
const DICT: Record<string, [string, string, string, string]> = {
  'engine.checkPlatform': ['Checking platform…', 'Проверяю платформу…', 'Comprobando la plataforma…', '正在检查平台…'],
  'engine.platformError': ['Unsupported platform: {0}/{1}', 'Неподдерживаемая платформа: {0}/{1}', 'Plataforma no compatible: {0}/{1}', '不支持的平台：{0}/{1}'],
  'engine.findRelease': ['Looking for the latest Basalt release on GitHub…', 'Ищу последний релиз Basalt на GitHub…', 'Busco la última versión de Basalt en GitHub…', '正在 GitHub 上查找最新的 Basalt 版本…'],
  'engine.found': ['Found {0}: {1}', 'Найден {0}: {1}', 'Encontrado {0}: {1}', '找到 {0}：{1}'],
  'engine.noAsset': ['Release {0} has no archive for {1}', 'В релизе {0} нет архива для {1}', 'La versión {0} no tiene archivo para {1}', '版本 {0} 没有适用于 {1} 的压缩包'],
  'engine.downloadDetail': ['{0} — {1}/{2} GB · {3} MB/s', '{0} — {1} / {2} GB · {3} MB/s', '{0} — {1}/{2} GB · {3} MB/s', '{0} — {1}/{2} GB · {3} MB/s'],
  'engine.downloadDetailNoTotal': ['{0} — {1} GB · {2} MB/s', '{0} — {1} GB · {2} MB/s', '{0} — {1} GB · {2} MB/s', '{0} — {1} GB · {2} MB/s'],
  'engine.extract': ['Unpacking the archive…', 'Распаковываю архив…', 'Descomprimiendo el archivo…', '正在解压压缩包…'],
  'engine.unpackError': [
    'Extraction produced no bin/basalt — check the archive contents',
    'Распаковка не дала bin/basalt — проверьте содержимое архива',
    'La extracción no produjo bin/basalt — compruebe el contenido del archivo',
    '解压后未出现 bin/basalt——请检查压缩包内容',
  ],
  'engine.checkUv': ['Checking uv (Python environment manager)…', 'Проверяю uv (менеджер Python-окружения)…', 'Comprobando uv (gestor de entornos de Python)…', '正在检查 uv（Python 环境管理器）…'],
  'engine.uvMissing': ['uv not found — downloading it…', 'uv не найден — скачиваю его…', 'No se encontró uv — descargándolo…', '未找到 uv——正在下载…'],
  'engine.uvNoAsset': ['No uv archive found for your platform', 'Не нашёл архив uv для вашей платформы', 'No se encontró ningún archivo de uv para su plataforma', '未找到适用于您平台的 uv 压缩包'],
  'engine.uvDownload': ['uv {0} — {1} MB', 'uv {0} — {1} MB', 'uv {0} — {1} MB', 'uv {0} — {1} MB'],
  'engine.uvNotFound': ['Could not find the uv executable in the archive', 'Не нашёл исполняемый файл uv в архиве', 'No se encontró el ejecutable de uv en el archivo', '在压缩包中未找到 uv 可执行文件'],
  'engine.venv': [
    'Creating the Python environment (uv sync)… This may take a few minutes.',
    'Создаю Python-окружение (uv sync)… Это может занять несколько минут.',
    'Creando el entorno de Python (uv sync)… Esto puede tardar unos minutos.',
    '正在创建 Python 环境（uv sync）…这可能需要几分钟。',
  ],
  'engine.venvError': ['uv sync exited with code {0}', 'uv sync завершился с кодом {0}', 'uv sync finalizó con el código {0}', 'uv sync 以代码 {0} 退出'],
  'engine.done': ['Basalt {0} installed to {1}', 'Basalt {0} установлен в {1}', 'Basalt {0} instalado en {1}', 'Basalt {0} 已安装到 {1}'],
  'engine.cancelled': ['Installation cancelled', 'Установка отменена', 'Instalación cancelada', '安装已取消'],
  'engine.alreadyRunning': ['Installation is already in progress', 'Установка уже идёт', 'La instalación ya está en curso', '安装正在进行中'],
  'engine.notInstalled': ['Engine is not installed', 'Движок не установлен', 'El motor no está instalado', '引擎未安装'],
  'engine.repairDone': ['Environment repaired', 'Окружение починено', 'Entorno reparado', '环境已修复'],
  'engine.repairCancelled': ['Repair cancelled', 'Починка отменена', 'Reparación cancelada', '修复已取消'],

  // download verification (engine archive + uv)
  'engine.verifying': ['Verifying {0}…', 'Проверяю {0}…', 'Verificando {0}…', '正在校验 {0}…'],
  'engine.verified': ['{0} verified', '{0} — контрольная сумма совпала', '{0} verificado', '{0} 校验通过'],
  'engine.verifySkipped': [
    'No published checksum for {0} — skipping verification',
    'Для {0} нет опубликованной контрольной суммы — проверка пропущена',
    'No hay suma de comprobación publicada para {0} — se omite la verificación',
    '{0} 没有公开的校验和——跳过校验',
  ],
  'engine.verifyFailed': [
    'Checksum mismatch for {0}: expected {1}, got {2} — installation aborted, nothing was extracted',
    'Контрольная сумма {0} не совпала: ожидалось {1}, получено {2} — установка прервана, ничего не распаковано',
    'La suma de comprobación de {0} no coincide: se esperaba {1}, se obtuvo {2} — instalación abortada, no se extrajo nada',
    '{0} 校验和不匹配：期望 {1}，实际 {2}——安装已中止，未解压任何内容',
  ],
  'engine.sigInvalid': [
    'The release manifest signature could not be verified — refusing to install {0}',
    'Не удалось проверить подпись манифеста релиза — установка {0} отклонена',
    'No se pudo verificar la firma del manifiesto del release — se rechaza la instalación de {0}',
    '无法验证发布清单签名——拒绝安装 {0}',
  ],
  'engine.manifestEntry': [
    'The signed release manifest has no valid entry for {0}',
    'В подписанном манифесте релиза нет корректной записи для {0}',
    'El manifiesto firmado del release no tiene una entrada válida para {0}',
    '已签名的发布清单中没有 {0} 的有效条目',
  ],
  'server.readyDetail': ['Server ready', 'Сервер готов', 'Servidor listo', '服务器就绪'],
  'server.starting': ['Starting basalt serve…', 'Запускаю basalt serve…', 'Iniciando basalt serve…', '正在启动 basalt serve…'],
  'server.lanKeyOn': [
    'LAN sharing on: the API (/v1/*) now requires a key — the app sends it automatically, the key is shown in the LAN card on this tab',
    'Открытие в локальную сеть включено: API (/v1/*) теперь требует ключ — приложение отправляет его само, ключ показан в карточке «Локальная сеть» на этой вкладке',
    'Uso en red local activado: la API (/v1/*) ahora requiere una clave — la app la envía automáticamente, la clave se muestra en la tarjeta «Red local» de esta pestaña',
    '已开启局域网共享：API（/v1/*）现在需要密钥——应用会自动发送，密钥显示在此标签页的“局域网”卡片中',
  ],
  'server.lanKeyFail': [
    'LAN sharing could not write the API key file — starting local-only (127.0.0.1) instead of exposing the server without a key',
    'Не удалось записать файл API-ключа для локальной сети — запускаю только локально (127.0.0.1) вместо открытия сервера без ключа',
    'No se pudo escribir el archivo de clave API para la red local — se inicia solo en local (127.0.0.1) en lugar de exponer el servidor sin clave',
    '无法为局域网共享写入 API 密钥文件——将仅以本地模式（127.0.0.1）启动，而不是在无密钥的情况下开放服务器',
  ],

  // readiness checks
  'checks.engine': ['Engine: {0}', 'Движок: {0}', 'Motor: {0}', '引擎：{0}'],
  'checks.venvOk': ['Python environment: ready', 'Python-окружение: готово', 'Entorno de Python: listo', 'Python 环境：就绪'],
  'checks.venvFail': ['Python environment missing — run the install above (uv sync)', 'Python-окружение отсутствует — запустите установку выше (uv sync)', 'Falta el entorno de Python — ejecute la instalación de arriba (uv sync)', '缺少 Python 环境——请运行上方的安装（uv sync）'],
  'checks.uvOk': ['uv: found', 'uv: найден', 'uv: encontrado', 'uv：已找到'],
  'checks.uvFail': ['uv not found — it will be downloaded during the install', 'uv не найден — скачается при установке', 'No se encontró uv — se descargará durante la instalación', '未找到 uv——安装时会自动下载'],
  'checks.noGpu': ['No NVIDIA GPU found (nvidia-smi unavailable)', 'Видеокарта NVIDIA не найдена (nvidia-smi недоступен)', 'No se encontró ninguna GPU NVIDIA (nvidia-smi no disponible)', '未找到 NVIDIA GPU（nvidia-smi 不可用）'],
  'checks.gpu': ['GPU: {0} · driver {1} — {2}', 'GPU: {0} · драйвер {1} — {2}', 'GPU: {0} · controlador {1} — {2}', 'GPU：{0} · 驱动 {1}——{2}'],
  'checks.driverOk': ['R580+ — OK', 'R580+ — ок', 'R580+ — OK', 'R580+——正常'],
  'checks.driverOld': ['too old — R580+ required', 'старый — нужен R580+', 'demasiado antiguo — se requiere R580+', '过旧——需要 R580+'],
  'checks.cublasOk': ['cuBLAS 13: found', 'cuBLAS 13: найден', 'cuBLAS 13: encontrado', 'cuBLAS 13：已找到'],
  'checks.cublasFailWin': [
    'cuBLAS 13 DLLs missing (cublas64_13.dll, cublasLt64_13.dll) — install the CUDA 13 toolkit or put the DLLs beside basalt.exe',
    'Нет DLL cuBLAS 13 (cublas64_13.dll, cublasLt64_13.dll) — установите CUDA 13 toolkit или положите DLL рядом с basalt.exe',
    'Faltan las DLL de cuBLAS 13 (cublas64_13.dll, cublasLt64_13.dll) — instale el CUDA 13 toolkit o coloque las DLL junto a basalt.exe',
    '缺少 cuBLAS 13 DLL（cublas64_13.dll、cublasLt64_13.dll）——请安装 CUDA 13 toolkit，或将 DLL 放在 basalt.exe 旁边',
  ],
  'checks.cublasFailLinux': [
    'cuBLAS 13 libraries missing (libcublas.so.13, libcublasLt.so.13) — install the CUDA 13 toolkit',
    'Нет библиотек cuBLAS 13 (libcublas.so.13, libcublasLt.so.13) — установите CUDA 13 toolkit',
    'Faltan las bibliotecas de cuBLAS 13 (libcublas.so.13, libcublasLt.so.13) — instale el CUDA 13 toolkit',
    '缺少 cuBLAS 13 库（libcublas.so.13、libcublasLt.so.13）——请安装 CUDA 13 toolkit',
  ],
  'checks.ffmpegOk': ['FFmpeg (video): found ({0})', 'FFmpeg (видео): найден ({0})', 'FFmpeg (vídeo): encontrado ({0})', 'FFmpeg（视频）：已找到（{0}）'],
  'checks.ffmpegFail': [
    'FFmpeg missing — video will not work. Download it on the "Server" tab',
    'FFmpeg не найден — видео работать не будет. Скачайте его на вкладке «Сервер»',
    'Falta FFmpeg — el vídeo no funcionará. Descárguelo en la pestaña «Servidor»',
    '缺少 FFmpeg——视频将无法使用。请在“服务器”标签页下载',
  ],
  'checks.ffmpegSkip': ['FFmpeg (video): not needed — vision is off for all models', 'FFmpeg (видео): не нужен — vision выключен у всех моделей', 'FFmpeg (vídeo): no es necesario — la función de visión está desactivada en todos los modelos', 'FFmpeg（视频）：无需——所有模型都已关闭视觉功能'],

  // ffmpeg download
  'ffmpeg.unsupported': [
    'Automatic FFmpeg download is Windows x64 only — install FFmpeg 6-9 with your package manager',
    'Автоскачивание FFmpeg доступно только на Windows x64 — установите FFmpeg 6-9 через пакетный менеджер',
    'La descarga automática de FFmpeg solo está disponible en Windows x64 — instale FFmpeg 6-9 con su gestor de paquetes',
    'FFmpeg 自动下载仅支持 Windows x64——请使用包管理器安装 FFmpeg 6-9',
  ],
  'ffmpeg.noAsset': ['No FFmpeg archive found in the latest BtbN release', 'Не нашёл архив FFmpeg в последнем релизе BtbN', 'No se encontró ningún archivo de FFmpeg en la última versión de BtbN', '在 BtbN 的最新版本中未找到 FFmpeg 压缩包'],
  'ffmpeg.noDll': ['The FFmpeg archive contains no DLLs', 'В архиве FFmpeg нет DLL', 'El archivo de FFmpeg no contiene DLL', 'FFmpeg 压缩包中没有 DLL'],
  'ffmpeg.downloadDetail': ['FFmpeg — {0}%', 'FFmpeg — {0}%', 'FFmpeg — {0}%', 'FFmpeg — {0}%'],
  'ffmpeg.extract': ['Unpacking the archive…', 'Распаковываю архив…', 'Descomprimiendo el archivo…', '正在解压压缩包…'],
  'ffmpeg.copying': ['Copying the DLLs beside basalt.exe…', 'Копирую DLL рядом с basalt.exe…', 'Copiando las DLL junto a basalt.exe…', '正在把 DLL 复制到 basalt.exe 旁边…'],
  'ffmpeg.done': ['FFmpeg installed to {0}', 'FFmpeg установлен в {0}', 'FFmpeg instalado en {0}', 'FFmpeg 已安装到 {0}'],
  'ffmpeg.alreadyRunning': ['The FFmpeg download is already in progress', 'Скачивание FFmpeg уже идёт', 'La descarga de FFmpeg ya está en curso', 'FFmpeg 正在下载中'],
  'ffmpeg.linuxHint': [
    'Install the distribution FFmpeg runtime libraries (libavformat and siblings, releases 6-9)',
    'Установите рантайм-библиотеки FFmpeg дистрибутива (libavformat и соседние, релизы 6-9)',
    'Instale las bibliotecas de tiempo de ejecución de FFmpeg de su distribución (libavformat y las afines, versiones 6-9)',
    '请安装发行版的 FFmpeg 运行库（libavformat 及相关库，6-9 版本）',
  ],
  'server.noModels': [
    'No model selected. Open "Models" and enable one for the server.',
    'Не выбрана ни одна модель. Откройте «Модели» и включите нужную для сервера.',
    'No hay ningún modelo seleccionado. Abra «Modelos» y active uno para el servidor.',
    '未选择任何模型。请打开“模型”，为服务器启用一个。',
  ],
  'integrations.opencodeParseError': [
    'The opencode config file exists but is not valid JSON. Fix it first — Basalt Hub did not touch it.',
    'Файл конфига opencode существует, но это не валидный JSON. Сначала поправьте его — Basalt Hub его не трогал.',
    'El archivo de config de opencode existe pero no es JSON válido. Corríjelo primero: Basalt Hub no lo ha tocado.',
    '配置文件 opencode 存在，但不是有效的 JSON。请先修复它——Basalt Hub 没有改动它。',
  ],

  // engine benchmark
  'bench.engineDown': [
    'The engine is not running — start the server on the "Server" tab.',
    'Движок не запущен — запустите сервер на вкладке «Сервер».',
    'El motor no está en ejecución — inicie el servidor en la pestaña «Servidor».',
    '引擎未运行——请在“服务器”标签页启动服务器。',
  ],
  'bench.busy': ['A benchmark is already running', 'Тест производительности уже выполняется', 'Ya se está ejecutando una prueba de rendimiento', '性能测试已在运行'],
  'bench.noTokens': [
    'The engine returned no tokens — check the server log and try again.',
    'Движок не вернул ни одного токена — проверьте журнал сервера и попробуйте снова.',
    'El motor no devolvió ningún token — compruebe el registro del servidor e inténtelo de nuevo.',
    '引擎未返回任何 token——请检查服务器日志，然后重试。',
  ],
  'server.loadingModel': ['Loading model…', 'Модель загружается…', 'Cargando el modelo…', '正在加载模型…'],
  'engine.stoppingServer': [
    'Stopping the server for the update…',
    'Останавливаю сервер на время обновления…',
    'Deteniendo el servidor para la actualización…',
    '为更新停止服务器…',
  ],
  'engine.restartingServer': [
    'Restarting the server…',
    'Перезапускаю сервер…',
    'Reiniciando el servidor…',
    '重新启动服务器…',
  ],
  'server.loadingModelPct': [
    'Loading model… {0}%',
    'Модель загружается… {0}%',
    'Cargando el modelo… {0}%',
    '正在加载模型… {0}%',
  ],
  'server.exited': ['Process exited with code {0}', 'Процесс завершился с кодом {0}', 'El proceso finalizó con el código {0}', '进程以代码 {0} 退出'],
  'chat.busy': ['Wait for the current response to finish', 'Дождитесь окончания текущего ответа', 'Espere a que finalice la respuesta actual', '请等待当前回复完成'],
  'update.alreadyDownloading': ['The update download is already in progress', 'Обновление уже скачивается', 'La descarga de la actualización ya está en curso', '更新正在下载中'],
  'update.installInProgress': ['The update is already being installed', 'Обновление уже устанавливается', 'La actualización ya se está instalando', '更新正在安装中'],
  'update.notDownloadable': ['No in-app installer for this platform — use the download page', 'Для этой платформы нет встроенного установщика — используйте страницу загрузки', 'No hay instalador integrado para esta plataforma — use la página de descargas', '此平台没有应用内安装程序——请使用下载页面'],
  'update.noDownload': ['The installer is not downloaded yet', 'Установщик ещё не скачан', 'El instalador aún no se ha descargado', '安装程序尚未下载'],
  'update.downloadStalled': [
    'The update download stalled — no data for 30 seconds. Check your connection and try again.',
    'Скачивание обновления зависло — нет данных 30 секунд. Проверьте соединение и попробуйте снова.',
    'La descarga de la actualización se detuvo — sin datos durante 30 segundos. Compruebe la conexión e inténtelo de nuevo.',
    '更新下载已停滞——30 秒内没有数据。请检查网络连接并重试。',
  ],

  // tray
  'tray.show': ['Show Basalt Hub', 'Показать Basalt Hub', 'Mostrar Basalt Hub', '显示 Basalt Hub'],
  'tray.quit': ['Quit', 'Выход', 'Salir', '退出'],
  'tray.startServer': ['Start server', 'Запустить сервер', 'Iniciar el servidor', '启动服务器'],
  'tray.stopServer': ['Stop server', 'Остановить сервер', 'Detener el servidor', '停止服务器'],
  'tray.serverStatus.stopped': ['Server: stopped', 'Сервер: остановлен', 'Servidor: detenido', '服务器：已停止'],
  'tray.serverStatus.starting': ['Server: starting…', 'Сервер: запускается…', 'Servidor: iniciando…', '服务器：正在启动…'],
  'tray.serverStatus.loading': ['Server: loading model…', 'Сервер: загружает модель…', 'Servidor: cargando el modelo…', '服务器：正在加载模型…'],
  'tray.serverStatus.ready': ['Server: running', 'Сервер: работает', 'Servidor: en ejecución', '服务器：运行中'],
  'tray.serverStatus.error': ['Server: error', 'Сервер: ошибка', 'Servidor: error', '服务器：错误'],
  'tray.tipLan': ['Basalt Hub — server shared on LAN', 'Basalt Hub — сервер открыт в LAN', 'Basalt Hub — servidor compartido en LAN', 'Basalt Hub — 服务器已共享到局域网'],

  // notifications
  'notify.downloadTitle': ['Basalt Hub', 'Basalt Hub', 'Basalt Hub', 'Basalt Hub'],
  'notify.downloadBody': ['Model download finished: {0}', 'Загрузка модели завершена: {0}', 'Descarga del modelo finalizada: {0}', '模型下载完成：{0}'],
  'notify.genTitle': ['Basalt Hub', 'Basalt Hub', 'Basalt Hub', 'Basalt Hub'],
  'notify.genBody': ['The response is ready', 'Ответ готов', 'La respuesta está lista', '回复已就绪'],

  // chat attachments (file reading)
  'files.pdfNoText': [
    'No text found in this PDF — it looks like a scanned image',
    'В этом PDF не нашлось текста — похоже, это скан',
    'No se ha encontrado texto en este PDF — parece una imagen escaneada',
    '此 PDF 中未找到文本——看起来是扫描图像',
  ],
  'files.binary': ['This file is not plain text', 'Это не текстовый файл', 'Este archivo no es texto sin formato', '此文件不是纯文本'],
  'files.empty': ['The file is empty', 'Файл пустой', 'El archivo está vacío', '文件为空'],
  'files.pdfError': ['Could not read the PDF: {0}', 'Не удалось прочитать PDF: {0}', 'No se pudo leer el PDF: {0}', '无法读取 PDF：{0}'],
  'files.readError': ['Could not read the file: {0}', 'Не удалось прочитать файл: {0}', 'No se pudo leer el archivo: {0}', '无法读取文件：{0}'],

  // model downloads
  'models.diskSpaceError': [
    'Not enough free disk space: the model needs about {0} GB, but only {1} GB is free ({2}). Free up some space and try again.',
    'Не хватает места на диске: модели нужно около {0} GB, а свободно только {1} GB ({2}). Освободите место и попробуйте снова.',
    'No hay espacio suficiente en disco: el modelo necesita unos {0} GB, pero solo hay {1} GB libres ({2}). Libere espacio e inténtelo de nuevo.',
    '磁盘可用空间不足：模型大约需要 {0} GB，但仅剩余 {1} GB 可用（{2}）。请释放一些空间后重试。',
  ],
  'models.alreadyDownloading': [
    'This file is already downloading',
    'Этот файл уже скачивается',
    'Este archivo ya se está descargando',
    '该文件正在下载中',
  ],
  'models.alreadyDownloaded': [
    'This file has already been downloaded',
    'Файл уже скачан',
    'Este archivo ya se ha descargado',
    '该文件已下载',
  ],
  'models.deleteOutside': [
    'Deleting outside the models folder is not allowed',
    'Удаление вне папки моделей запрещено',
    'No se permite eliminar fuera de la carpeta de modelos',
    '禁止删除模型文件夹之外的文件',
  ],
  'models.pathOutside': [
    'The file path escapes the destination folder — download refused',
    'Путь к файлу выходит за пределы папки назначения — загрузка отклонена',
    'La ruta del archivo escapa de la carpeta de destino — descarga rechazada',
    '文件路径超出目标文件夹——下载已拒绝',
  ],

  // server
  'server.portBusy': [
    'Port {0} is already used by another program. Change the port in Settings, then start the server again.',
    'Порт {0} уже занят другой программой. Измените порт в настройках и запустите сервер снова.',
    'El puerto {0} ya lo está usando otro programa. Cambie el puerto en Ajustes y vuelva a iniciar el servidor.',
    '端口 {0} 已被其他程序占用。请在设置中更改端口，然后重新启动服务器。',
  ],
  'server.crashRestart': [
    'The engine exited unexpectedly — restarting automatically (attempt {0} of 3)',
    'Движок завершился неожиданно — перезапускаю автоматически (попытка {0} из 3)',
    'El motor terminó inesperadamente — reiniciando automáticamente (intento {0} de 3)',
    '引擎意外退出——正在自动重启（第 {0}/3 次尝试）',
  ],
  'server.restarting': ['Restarting the engine…', 'Перезапускаю движок…', 'Reiniciando el motor…', '正在重启引擎…'],

  // model download integrity
  'models.sizeMismatch': [
    'The downloaded file does not match the expected size ({0} MB instead of {1} MB) — it was removed; please retry the download.',
    'Загруженный файл не совпал по размеру с ожидаемым ({0} MB вместо {1} MB) — он удалён; попробуйте скачать заново.',
    'El archivo descargado no coincide con el tamaño esperado ({0} MB en lugar de {1} MB) — se ha eliminado; vuelva a descargarlo.',
    '下载的文件与预期大小不符（{0} MB 而非 {1} MB）——已将其删除；请重新下载。',
  ],

  // conversation title generation
  'chat.titleSystem': [
    'You generate short conversation titles. Reply with ONLY the title: 2 to 5 words, no quotes, no trailing punctuation, in the same language as the conversation.',
    'Генерируй короткие названия диалогов. Отвечай ТОЛЬКО названием: 2–5 слов, без кавычек и точки в конце, на языке диалога.',
    'Generas títulos breves para conversaciones. Responde SOLO con el título: de 2 a 5 palabras, sin comillas ni puntuación al final, en el mismo idioma que la conversación.',
    '你负责生成简短的对话标题。只回复标题本身：2 到 5 个词，不要引号，末尾不要标点，并使用与对话相同的语言。',
  ],
  'chat.titleUser': [
    'Conversation start:\nUser: {0}\nAssistant: {1}',
    'Начало диалога:\nПользователь: {0}\nАссистент: {1}',
    'Inicio de la conversación:\nUsuario: {0}\nAsistente: {1}',
    '对话开始：\n用户：{0}\n助手：{1}',
  ],

  // model pack update checking (models:checkUpdates notification)
  'notify.modelUpdateTitle': ['Basalt Hub', 'Basalt Hub', 'Basalt Hub', 'Basalt Hub'],
  'notify.modelUpdateBody': [
    'Model file updated on Hugging Face: {0} — re-download it on the Models page.',
    'Файл модели обновлён на Hugging Face: {0} — скачайте его заново на вкладке «Модели».',
    'El archivo del modelo se actualizó en Hugging Face: {0} — vuelve a descargarlo en la página «Modelos».',
    'Hugging Face 上的模型文件已更新：{0}——请在“模型”页面重新下载。',
  ],

  // LAN web chat page (electron/lib/webchat.ts): every string below is embedded
  // in the served HTML as a [en, ru, es, zh] tuple — the page switches
  // languages client-side, so all four languages travel together.
  'webchat.title': ['Basalt Chat', 'Чат Basalt', 'Chat de Basalt', 'Basalt 聊天'],
  'webchat.keyHint': [
    'Enter the API key shown in the Basalt Hub — Server tab, "Local network" card.',
    'Введите API-ключ из Basalt Hub — вкладка «Сервер», карточка «Локальная сеть».',
    'Introduce la clave API que aparece en Basalt Hub — pestaña «Servidor», tarjeta «Red local».',
    '请输入 Basalt Hub 中显示的 API 密钥——「服务器」标签页的「局域网」卡片。',
  ],
  'webchat.keyPlaceholder': ['API key', 'API-ключ', 'Clave API', 'API 密钥'],
  'webchat.keySave': ['Save', 'Сохранить', 'Guardar', '保存'],
  'webchat.keyWrong': ['Wrong key — ask the Hub for the current one.', 'Неверный ключ — возьмите актуальный в Hub.', 'Clave incorrecta — obtén la actual en el Hub.', '密钥错误——请从 Hub 获取最新密钥。'],
  'webchat.settings': ['Settings', 'Настройки', 'Ajustes', '设置'],
  'webchat.keyChange': ['Change key', 'Сменить ключ', 'Cambiar clave', '更换密钥'],
  'webchat.keyForget': ['Forget key', 'Забыть ключ', 'Olvidar clave', '清除密钥'],
  'webchat.model': ['Model', 'Модель', 'Modelo', '模型'],
  'webchat.modelLoading': ['Loading models…', 'Загружаю список моделей…', 'Cargando modelos…', '正在加载模型列表…'],
  'webchat.modelNone': ['No models — enable one in the Hub.', 'Нет моделей — включите одну в Hub.', 'No hay modelos — activa uno en el Hub.', '没有模型——请在 Hub 中启用一个。'],
  'webchat.modelError': ['Could not load models.', 'Не удалось загрузить модели.', 'No se pudieron cargar los modelos.', '模型加载失败。'],
  'webchat.placeholder': ['Message…', 'Сообщение…', 'Mensaje…', '消息…'],
  'webchat.send': ['Send', 'Отправить', 'Enviar', '发送'],
  'webchat.stop': ['Stop', 'Стоп', 'Detener', '停止'],
  'webchat.clear': ['Clear', 'Очистить', 'Vaciar', '清空'],
  'webchat.thinking': ['Thinking', 'Размышление', 'Pensando', '思考中'],
  'webchat.you': ['You', 'Вы', 'Tú', '你'],
  'webchat.bot': ['Assistant', 'Ассистент', 'Asistente', '助手'],
  'webchat.errAuth': [
    'Wrong API key — open Settings and enter the key from the Hub.',
    'Неверный API-ключ — откройте настройки и введите ключ из Hub.',
    'Clave API incorrecta — abre Ajustes e introduce la clave del Hub.',
    'API 密钥错误——请打开设置并输入 Hub 中的密钥。',
  ],
  'webchat.errModel': ['Model not found — pick another one.', 'Модель не найдена — выберите другую.', 'Modelo no encontrado — elige otro.', '未找到模型——请换一个。'],
  'webchat.errNetwork': [
    'Cannot reach the engine — check that the Basalt server is running.',
    'Движок недоступен — проверьте, запущен ли сервер Basalt.',
    'No se puede conectar al motor — comprueba que el servidor Basalt está en ejecución.',
    '无法连接引擎——请检查 Basalt 服务器是否正在运行。',
  ],
  'webchat.errGeneric': ['Request failed: {0}', 'Запрос не выполнен: {0}', 'La solicitud falló: {0}', '请求失败：{0}'],
};

/** Tuple position of each language inside a DICT entry; unknown values fall back to English. */
const LANG_INDEX: Record<string, number> = { en: 0, ru: 1, es: 2, zh: 3 };

export function tMain(key: string, ...args: (string | number)[]): string {
  const entry = DICT[key];
  if (!entry) return key;
  const lang: Lang = loadSettings().language;
  let s = entry[LANG_INDEX[lang] ?? 0];
  args.forEach((a, i) => {
    s = s.replace(`{${i}}`, String(a));
  });
  return s;
}

/**
 * The full 4-language tuple of a dictionary entry ([en, ru, es, zh]) — the LAN
 * web chat page embeds every language in the served HTML and switches
 * client-side, so it needs all four at once instead of the current one.
 * Empty tuple for unknown keys. (webchat feature)
 */
export function tMainAll(key: string): [string, string, string, string] {
  return DICT[key] ?? ['', '', '', ''];
}
