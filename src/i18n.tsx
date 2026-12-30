import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ru' | 'es' | 'zh';

/** All supported languages, in switcher order. */
export const LANGS: Lang[] = ['en', 'ru', 'es', 'zh'];

/** Short labels for the language switchers. */
export const LANG_LABELS: Record<Lang, string> = { en: 'EN', ru: 'RU', es: 'ES', zh: '中文' };

/** Full native names for the settings language card. */
export const LANG_FULL_LABELS: Record<Lang, string> = {
  en: 'English',
  ru: 'Русский',
  es: 'Español',
  zh: '中文',
};

/** [en, ru, es, zh] */
type Entry = [string, string, string, string];

const D: Record<string, Entry> = {
  // app / nav
  'brand.sub': ['local AI', 'локальный ИИ', 'IA local', '本地 AI'],
  'nav.setup': ['Setup', 'Установка', 'Instalación', '安装'],
  'nav.models': ['Models', 'Модели', 'Modelos', '模型'],
  'nav.chat': ['Chat', 'Чат', 'Chat', '聊天'],
  'nav.server': ['Server', 'Сервер', 'Servidor', '服务器'],
  'nav.console': ['Console', 'Консоль', 'Consola', '控制台'],
  'console.notReady': [
    'The Basalt web console is available when the server is running. Start the server on the "Server" tab first.',
    'Веб-консоль Basalt доступна, когда сервер запущен. Сначала запустите сервер на вкладке «Сервер».',
    'La consola web de Basalt está disponible cuando el servidor está en ejecución. Inicia primero el servidor en la pestaña «Servidor».',
    'Basalt Web 控制台仅在服务器运行时可用。请先在"服务器"标签页启动服务器。',
  ],
  'console.goServer': ['Go to the "Server" tab', 'Открыть вкладку «Сервер»', 'Ir a la pestaña «Servidor»', '前往"服务器"标签页'],
  'console.reload': ['Reload the console', 'Перезагрузить консоль', 'Recargar la consola', '重新加载控制台'],
  'console.openExternal': ['Open in the external browser', 'Открыть во внешнем браузере', 'Abrir en el navegador externo', '在外部浏览器中打开'],
  'console.keyAuto': ['the API key is filled in automatically', 'API-ключ подставляется автоматически', 'la clave de API se completa automáticamente', 'API 密钥会自动填入'],
  'nav.integrations': ['Integrations', 'Интеграции', 'Integraciones', '集成'],
  'nav.settings': ['Settings', 'Настройки', 'Ajustes', '设置'],
  'nav.help': ['Help', 'Помощь', 'Ayuda', '帮助'],
  'status.stopped': ['Stopped', 'Остановлен', 'Detenido', '已停止'],
  'status.starting': ['Starting…', 'Запускается…', 'Iniciando…', '正在启动…'],
  'status.loading': ['Loading model…', 'Загрузка модели…', 'Cargando modelo…', '正在加载模型…'],
  'status.ready': ['Ready', 'Готов', 'Listo', '就绪'],
  'status.error': ['Error', 'Ошибка', 'Error', '错误'],
  'app.loading': ['Loading…', 'Загрузка…', 'Cargando…', '加载中…'],
  'lang.label': ['Language', 'Язык', 'Idioma', '语言'],

  // setup
  'setup.title': ['Setup', 'Установка', 'Instalación', '安装'],
  'setup.sub': [
    'Check your system and install the Basalt engine. Everything downloads automatically.',
    'Проверьте систему и установите движок Basalt. Всё скачается автоматически.',
    'Comprueba tu sistema e instala el motor Basalt. Todo se descarga automáticamente.',
    '检查系统并安装 Basalt 引擎。所有组件都会自动下载。',
  ],
  'setup.system': ['System check', 'Проверка системы', 'Comprobación del sistema', '系统检查'],
  'setup.checkingGpu': ['Checking the GPU…', 'Проверяю видеокарту…', 'Comprobando la GPU…', '正在检查 GPU…'],
  'setup.gpuRow': ['NVIDIA GPU', 'Видеокарта NVIDIA', 'GPU NVIDIA', 'NVIDIA 显卡'],
  'setup.driver': ['driver', 'драйвер', 'controlador', '驱动'],
  'setup.noGpu': [
    'No NVIDIA GPU found, or nvidia-smi is unavailable.',
    'Видеокарта NVIDIA не найдена или nvidia-smi недоступен.',
    'No se encontró ninguna GPU NVIDIA o nvidia-smi no está disponible.',
    '未找到 NVIDIA 显卡，或 nvidia-smi 不可用。',
  ],
  'setup.noGpuDetail': [
    'Basalt runs on NVIDIA Blackwell GPUs (RTX 50 series). The driver must be R580 or newer.',
    'Basalt работает на GPU NVIDIA Blackwell (RTX 50-й серии). Драйвер должен быть R580 или новее.',
    'Basalt funciona con GPU NVIDIA Blackwell (series RTX 50). El controlador debe ser R580 o posterior.',
    'Basalt 需要 NVIDIA Blackwell GPU（RTX 50 系列）。驱动必须为 R580 或更新版本。',
  ],
  'setup.engine': ['Basalt engine', 'Движок Basalt', 'Motor Basalt', 'Basalt 引擎'],
  'setup.notInstalled': ['not installed', 'не установлен', 'no instalado', '未安装'],
  'setup.installed': ['installed', 'установлен', 'instalado', '已安装'],
  'setup.pyEnv': ['Python environment', 'Python-окружение', 'entorno Python', 'Python 环境'],
  'setup.ready': ['ready', 'готово', 'listo', '就绪'],
  'setup.notCreated': ['not created (uv sync needed)', 'не создано (нужен uv sync)', 'no creado (se necesita uv sync)', '未创建（需要 uv sync）'],
  'setup.uv': ['uv', 'uv', 'uv', 'uv'],
  'setup.uvFound': ['found', 'найден', 'encontrado', '已找到'],
  'setup.uvMissing': ['not found', 'не найден', 'no encontrado', '未找到'],
  'setup.installDesc': [
    'The latest Basalt release (~80 MB) is downloaded from GitHub, unpacked into the app folder, and a Python environment is created. This takes a few minutes.',
    'Скачается последний релиз с GitHub (~80 MB), распакуется в папку приложения, затем создаётся Python-окружение. Это займёт несколько минут.',
    'Se descarga la última versión de Basalt desde GitHub (~80 MB), se descomprime en la carpeta de la aplicación y se crea un entorno Python. Esto tarda unos minutos.',
    '从 GitHub 下载最新版 Basalt（约 80 MB），解压到应用文件夹，然后创建 Python 环境。这需要几分钟。',
  ],
  'setup.installBtn': ['⬇ Install Basalt', '⬇ Установить Basalt', '⬇ Instalar Basalt', '⬇ 安装 Basalt'],
  'setup.reinstall': ['Reinstall / update', 'Переустановить / обновить', 'Reinstalar / actualizar', '重新安装 / 更新'],
  'setup.doctor': ['🔍 Check readiness', '🔍 Проверить готовность', '🔍 Comprobar preparación', '🔍 检查就绪状态'],
  'setup.checkRunning': ['Checking…', 'Проверяю…', 'Comprobando…', '正在检查…'],
  'setup.checkOk': ['Everything is ready', 'Всё готово', 'Todo está listo', '一切就绪'],
  'setup.checkProblems': ['Some checks failed — see the list below', 'Некоторые проверки не прошли — смотрите список', 'Algunas comprobaciones fallaron — mira la lista abajo', '部分检查未通过——请看下面的列表'],
  'setup.fixInstall': ['Install engine', 'Установить движок', 'Instalar el motor', '安装引擎'],
  'setup.fixEnv': ['Repair environment', 'Починить окружение', 'Reparar el entorno', '修复环境'],
  'setup.fixFfmpeg': ['Install FFmpeg', 'Установить FFmpeg', 'Instalar FFmpeg', '安装 FFmpeg'],
  'setup.fixDriver': ['Get drivers', 'Скачать драйвер', 'Obtener controladores', '下载驱动'],
  'setup.fixCuda': ['Get CUDA Toolkit', 'Скачать CUDA Toolkit', 'Obtener CUDA Toolkit', '下载 CUDA Toolkit'],
  'setup.repairRunning': ['Repairing…', 'Починка…', 'Reparando…', '修复中…'],
  'setup.openFolder': ['Open folder', 'Открыть папку', 'Abrir carpeta', '打开文件夹'],
  'setup.next': ['Next: pick a model →', 'Далее: выбрать модель →', 'Siguiente: elegir un modelo →', '下一步：选择模型 →'],
  'setup.running': ['Installing…', 'Идёт установка…', 'Instalando…', '正在安装…'],
  'setup.showLog': ['Show log', 'Показать журнал', 'Mostrar registro', '显示日志'],
  'setup.hideLog': ['Hide log', 'Скрыть журнал', 'Ocultar registro', '隐藏日志'],
  'setup.cancelInstall': ['Cancel', 'Отменить', 'Cancelar', '取消'],
  'setup.done': ['Installed successfully', 'Установлено успешно', 'Instalado correctamente', '安装成功'],
  'setup.failed': ['Error', 'Ошибка', 'Error', '错误'],
  'setup.whatNext': ["What's next", 'Что дальше', '¿Qué sigue?', '接下来做什么'],
  'setup.step1': ['Install the engine (button above).', 'Установите движок (кнопка выше).', 'Instala el motor (botón arriba).', '安装引擎（上方的按钮）。'],
  'setup.step2': [
    'Open "Models" and download one — Qwen4-35B-A3B is the easiest start.',
    'Откройте «Модели», скачайте одну — проще всего начать с Qwen4-35B-A3B.',
    'Abre «Modelos» y descarga uno — Qwen4-35B-A3B es lo más fácil para empezar.',
    '打开"模型"并下载一个——从 Qwen4-35B-A3B 开始最容易。',
  ],
  'setup.step3': ['Enable the model for the server and start the server.', 'Включите модель для сервера и запустите сервер.', 'Activa el modelo para el servidor e inicia el servidor.', '为服务器启用模型并启动服务器。'],
  'setup.step4': [
    'Chat in the "Chat" tab — everything is local, no data leaves your machine.',
    'Общайтесь в «Чате» — всё локально, данные никуда не уходят.',
    'Chatea en la pestaña «Chat» — todo es local, ningún dato sale de tu equipo.',
    '在"聊天"标签页聊天——一切都在本地进行，数据不会离开你的电脑。',
  ],
  'setup.helpLink': ['❓ Full guide — the "Help" tab', '❓ Подробная инструкция — вкладка «Помощь»', '❓ Guía completa — la pestaña «Ayuda»', '❓ 完整指南——"帮助"标签页'],

  // models
  'models.title': ['Models', 'Модели', 'Modelos', '模型'],
  'models.sub': [
    'Pick a model and a pack, download it, and enable it for the server. MoE models also work with limited VRAM — extra experts move to system RAM.',
    'Выберите модель и упаковку, скачайте и включите в сервер. MoE-модели могут работать и с нехваткой VRAM — лишние эксперты уходят в оперативную память.',
    'Elige un modelo y un paquete, descárgalo y actívalo en el servidor. Los modelos MoE también funcionan con VRAM limitada — los expertos adicionales pasan a la RAM del sistema.',
    '选择模型和版本包，下载并在服务器中启用。MoE 模型在 VRAM 不足时也能运行——多余的专家会移到系统内存。',
  ],
  'models.loadingCatalog': ['Loading the catalog from Hugging Face…', 'Загружаю каталог с Hugging Face…', 'Cargando el catálogo desde Hugging Face…', '正在从 Hugging Face 加载目录…'],
  'models.catalogError': ['Failed to load the catalog', 'Не удалось загрузить каталог', 'No se pudo cargar el catálogo', '加载目录失败'],
  'models.catalogErrorHint': [
    'Check your internet connection and reload.',
    'Проверьте подключение к интернету и обновите страницу.',
    'Comprueba tu conexión a internet y vuelve a cargar.',
    '请检查网络连接，然后重新加载。',
  ],
  'models.inServer': ['in server: {0}', 'в сервере: {0}', 'en el servidor: {0}', '服务器中：{0}'],
  'models.downloaded': ['downloaded', 'скачана', 'descargado', '已下载'],
  'models.recommended': ['recommended', 'рекомендуем', 'recomendado', '推荐'],
  'models.memLine': [
    'Your memory: {0} GB VRAM + {1} GB RAM — fit hints on every pack below',
    'Ваша память: {0} ГБ VRAM + {1} ГБ RAM — подсказки по упаковкам ниже',
    'Tu memoria: {0} GB de VRAM + {1} GB de RAM — pistas en cada paquete abajo',
    '你的内存：{0} GB 显存 + {1} GB 内存——下方每个包装都有适配提示',
  ],
  'models.fitNo': ['too big', 'не хватит памяти', 'no cabe', '放不下'],
  'models.fitTitle': [
    'Approximate placement on your machine: up to 92% of VRAM (the rest goes to the KV cache and the desktop) and up to 75% of RAM (the OS needs memory). MoE experts spill VRAM → RAM → NVMe: it works, but slower the further from VRAM. Dense models must fit in VRAM.',
    'Примерное размещение на твоей машине: до 92% VRAM (остальное — под KV-кэш и рабочий стол) и до 75% RAM (память нужна системе). MoE-эксперты перетекают VRAM → RAM → NVMe: работает, но чем дальше от VRAM, тем медленнее. Плотным моделям нужно место целиком в VRAM.',
    'Colocación aproximada en tu equipo: hasta el 92% de la VRAM (el resto es para la KV cache y el escritorio) y hasta el 75% de la RAM (el sistema necesita memoria). Los expertos MoE se derraman VRAM → RAM → NVMe: funciona, pero más lento cuanto más lejos de la VRAM. Los modelos densos deben caber en la VRAM.',
    '大致分布在你的机器上：最多 92% 显存（其余留给 KV 缓存和桌面）、最多 75% 内存（系统需要留余量）。MoE 专家按 显存 → 内存 → NVMe 溢出：可用，但离显存越远越慢。稠密模型必须完全放进显存。',
  ],
  'models.context': ['context {0}', 'контекст {0}', 'contexto {0}', '上下文 {0}'],
  'models.images': ['🖼 images', '🖼 картинки', '🖼 imágenes', '🖼 图像'],
  'models.video': ['🎬 video', '🎬 видео', '🎬 vídeo', '🎬 视频'],
  'models.download': ['⬇ Download ({0})', '⬇ Скачать ({0})', '⬇ Descargar ({0})', '⬇ 下载（{0}）'],
  'models.cancel': ['Cancel', 'Отменить', 'Cancelar', '取消'],
  'models.enable': ['▶ Enable in server', '▶ Включить в сервер', '▶ Activar en el servidor', '▶ 在服务器中启用'],
  'models.disable': ['Disable from server', 'Выключить из сервера', 'Desactivar del servidor', '从服务器停用'],
  'models.deleteFile': ['🗑 Delete file', '🗑 Удалить файл', '🗑 Eliminar archivo', '🗑 删除文件'],
  'models.confirmDelete': ['Delete the file {0} from disk?', 'Удалить файл {0} с диска?', '¿Eliminar el archivo {0} del disco?', '要从磁盘删除文件 {0} 吗？'],
  'models.downloadError': ['Download error: {0}', 'Ошибка скачивания: {0}', 'Error de descarga: {0}', '下载错误：{0}'],
  'models.cancelled': ['cancelled', 'отменено', 'cancelada', '已取消'],
  'models.etaSec': ['~{0} s left', 'осталось ~{0} с', 'quedan ~{0} s', '剩余约 {0} 秒'],
  'models.etaMin': ['~{0} min left', 'осталось ~{0} мин', 'quedan ~{0} min', '剩余约 {0} 分钟'],
  'models.etaHour': ['~{0} h left', 'осталось ~{0} ч', 'quedan ~{0} h', '剩余约 {0} 小时'],
  'models.modalTitle': ['Enable {0} in the server', 'Включить {0} в сервер', 'Activar {0} en el servidor', '在服务器中启用 {0}'],
  'models.aliasLabel': ['Model alias — the name shown in chat', 'Имя модели (алиас) — по нему она будет видна в чате', 'Alias del modelo — el nombre que se muestra en el chat', '模型别名——聊天中显示的名称'],
  'models.kvLabel': ['KV cache (context compression)', 'KV-кэш (сжатие контекста)', 'Caché KV (compresión de contexto)', 'KV 缓存（上下文压缩）'],
  'models.kvInt8': ['int8 — saves memory (recommended)', 'int8 — экономит память (рекомендуется)', 'int8 — ahorra memoria (recomendado)', 'int8——节省内存（推荐）'],
  'models.kvFp8': ['fp8 — balances quality and memory', 'fp8 — баланс качества и памяти', 'fp8 — equilibrio entre calidad y memoria', 'fp8——兼顾质量与内存'],
  'models.kvFp16': ['fp16 — best quality', 'fp16 — максимальное качество', 'fp16 — máxima calidad', 'fp16——最佳质量'],
  'models.kvDefault': ['default', 'по умолчанию', 'predeterminado', '默认'],
  'models.kvExperimental': ['experimental', 'экспериментально', 'experimental', '实验性'],
  'models.ctxLabel': ['Max context (tokens)', 'Максимальный контекст (токенов)', 'Contexto máximo (tokens)', '最大上下文（tokens）'],
  'models.ctxLittle': ['{0} — little memory', '{0} — мало памяти', '{0} — poca memoria', '{0}——占用内存少'],
  'models.ctxMuch': ['{0} — lots of memory', '{0} — много памяти', '{0} — mucha memoria', '{0}——占用内存多'],
  'models.aliasError': ['Enter a model alias', 'Введите имя (алиас) модели', 'Introduce un alias de modelo', '请输入模型别名'],
  'models.enableBtn': ['Enable', 'Включить', 'Activar', '启用'],
  'models.visionLabel': ['Vision — images and video', 'Vision — картинки и видео', 'Vision — imágenes y vídeo', 'Vision——图像和视频'],
  'models.visionOff': ['off — no image input', 'off — без картинок', 'off — sin entrada de imágenes', 'off——无图像输入'],
  'models.visionDynamic': ['dynamic — on the GPU inside the engine (recommended)', 'dynamic — на GPU внутри движка (рекомендуется)', 'dynamic — en la GPU dentro del motor (recomendado)', 'dynamic——在引擎内的 GPU 上（推荐）'],
  'models.visionGpu': ['GPU 0 — separate encoder process on the card', 'GPU 0 — отдельный энкодер на карте', 'GPU 0 — proceso codificador aparte en la tarjeta', 'GPU 0——显卡上独立的编码进程'],
  'models.visionCpu': ['cpu — slow, no VRAM cost', 'cpu — медленно, без затрат VRAM', 'cpu — lento, sin costo de VRAM', 'cpu——慢，不占 VRAM'],
  'models.visionHint': [
    'Only vision-capable models accept images. Video additionally needs FFmpeg — the app downloads it automatically when missing (progress on the "Server" tab).',
    'Картинки принимают только модели с поддержкой vision. Для видео дополнительно нужен FFmpeg — приложение скачает его автоматически, если его нет (прогресс на вкладке «Сервер»).',
    'Solo los modelos con soporte de vision aceptan imágenes. El vídeo además necesita FFmpeg — la app lo descarga automáticamente si falta (progreso en la pestaña «Servidor»).',
    '只有支持 vision 的模型才能接受图像。视频还需要 FFmpeg——应用会在缺失时自动下载（进度见"服务器"标签页）。',
  ],
  'models.visionNoSupport': [
    'This model does not accept image input — its vision setting stays off.',
    'Эта модель не принимает картинки — настройка vision останется выключенной.',
    'Este modelo no acepta imágenes — su ajuste de vision permanece desactivado.',
    '此模型不接受图像输入——其 vision 设置将保持关闭。',
  ],
  'models.ffmpegStarting': [
    'FFmpeg was missing — it is downloading in the background now (watch the "Server" tab).',
    'FFmpeg не был найден — скачиваю его в фоне сейчас (следите за вкладкой «Сервер»).',
    'Faltaba FFmpeg — se está descargando en segundo plano (mira la pestaña «Servidor»).',
    '缺少 FFmpeg——正在后台下载（请关注"服务器"标签页）。',
  ],

  // chat
  'chat.newChat': ['+ New chat', '+ Новый чат', '+ Nuevo chat', '+ 新对话'],
  'chat.noConvs': ['No conversations yet', 'Диалогов пока нет', 'Aún no hay conversaciones', '还没有对话'],
  'chat.params': ['Parameters', 'Параметры', 'Parámetros', '参数'],
  'chat.temperature': ['Temperature', 'Temperature', 'Temperatura', '温度'],
  'chat.maxTokens': ['Max tokens', 'Макс. токенов', 'Máx. tokens', '最大 token 数'],
  'chat.reasoning': ['Reasoning', 'Размышление', 'Razonamiento', '推理'],
  'chat.reasonOff': ['off', 'выключено', 'desactivado', '关闭'],
  'chat.reasonLow': ['low', 'низкое', 'bajo', '低'],
  'chat.reasonMedium': ['medium', 'среднее', 'medio', '中'],
  'chat.reasonHigh': ['high', 'высокое', 'alto', '高'],
  'chat.noModel': ['— no model selected —', '— модель не выбрана —', '— no se eligió ningún modelo —', '— 未选择模型 —'],
  'chat.serverNotReady': ['server not ready', 'сервер не готов', 'servidor no listo', '服务器未就绪'],
  'chat.setup': ['setup', 'установка', 'instalación', '安装'],
  'chat.empty': [
    'Write a message — the answer will appear here. Everything runs on your computer.',
    'Напишите сообщение — ответ появится здесь. Все вычисления идут на вашем компьютере.',
    'Escribe un mensaje — la respuesta aparecerá aquí. Todo se ejecuta en tu equipo.',
    '写一条消息——回答会显示在这里。所有计算都在你的电脑上进行。',
  ],
  'chat.placeholder': [
    'Write a message… (Enter to send, Shift+Enter for a new line)',
    'Напишите сообщение… (Enter — отправить, Shift+Enter — новая строка)',
    'Escribe un mensaje… (Enter para enviar, Shift+Enter para una nueva línea)',
    '写消息…（Enter 发送，Shift+Enter 换行）',
  ],
  'chat.placeholderNoServer': ['Start the server first', 'Сначала запустите сервер', 'Primero inicia el servidor', '请先启动服务器'],
  'chat.stop': ['⬛ Stop', '⬛ Стоп', '⬛ Detener', '⬛ 停止'],
  'chat.typing': ['Typing…', 'Печатает…', 'Escribiendo…', '正在输入…'],
  'chat.stats': ['{0} tokens · ~{1} tok/s', '{0} токенов · ~{1} ток/с', '{0} tokens · ~{1} tok/s', '{0} tokens · ~{1} tok/s'],
  'chat.thinking': ['💭 Reasoning ({0} chars)', '💭 Размышление ({0} симв.)', '💭 Razonamiento ({0} caracteres)', '💭 推理（{0} 字符）'],
  'chat.noModelError': [
    'The server is not running or the model is missing. Open the "Server" tab and start the server.',
    'Сервер не запущен или модели нет в списке. Откройте вкладку «Сервер» и запустите сервер.',
    'El servidor no está en ejecución o falta el modelo. Abre la pestaña «Servidor» e inicia el servidor.',
    '服务器未运行或模型缺失。打开"服务器"标签页并启动服务器。',
  ],
  'chat.attachTitle': [
    'Attach images (vision models only) or files: txt, md, csv, json, log, pdf',
    'Прикрепить изображения (только vision-модели) или файлы: txt, md, csv, json, log, pdf',
    'Adjuntar imágenes (solo modelos con vision) o archivos: txt, md, csv, json, log, pdf',
    '附加图像（仅限 vision 模型）或文件：txt、md、csv、json、log、pdf',
  ],
  'chat.attachRemove': ['Remove', 'Убрать', 'Quitar', '移除'],
  'chat.fileTooMany': ['Up to 3 files per message', 'Не больше 3 файлов в одном сообщении', 'Hasta 3 archivos por mensaje', '每条消息最多 3 个文件'],
  'chat.fileTooBig': ['"{0}" is too large — 50 MB max', '«{0}» слишком большой — максимум 50 MB', '«{0}» es demasiado grande — máximo 50 MB', '"{0}" 太大——最大 50 MB'],
  'chat.fileUnsupported': [
    '"{0}" cannot be attached — supported: txt, md, csv, json, log, pdf and images',
    '«{0}» не прикрепить — поддерживаются txt, md, csv, json, log, pdf и изображения',
    'No se puede adjuntar «{0}» — compatibles: txt, md, csv, json, log, pdf e imágenes',
    '无法附加"{0}"——支持：txt、md、csv、json、log、pdf 和图像',
  ],
  'chat.fileReading': ['Reading files…', 'Читаю файлы…', 'Leyendo archivos…', '正在读取文件…'],
  'chat.fileChars': ['{0} characters', '{0} символов', '{0} caracteres', '{0} 个字符'],
  'chat.fileTrimmed': ['trimmed to the first 30k characters', 'обрезан до первых 30k символов', 'recortado a los primeros 30k caracteres', '已截断为前 30k 字符'],
  'chat.fileBlockNote': ['Attached file: {0}', 'Прикреплённый файл: {0}', 'Archivo adjunto: {0}', '附加的文件：{0}'],
  'chat.exportFiles': ['Attached files: {0}', 'Прикреплённые файлы: {0}', 'Archivos adjuntos: {0}', '附加的文件：{0}'],

  // server
  'server.title': ['Server', 'Сервер', 'Servidor', '服务器'],
  'server.errCrash': ['The engine crashed {0} times in a row', 'Движок упал {0} раз подряд', 'El motor falló {0} veces seguidas', '引擎连续 {0} 次崩溃'],
  'server.errCrashDesc': [
    'Automatic restarts are paused so the app does not loop forever. Check the log below for the cause, fix it, and start the server again.',
    'Автоматические перезапуски приостановлены, чтобы приложение не зацикливалось. Посмотрите в лог ниже причину, устраните её и запустите сервер снова.',
    'Los reinicios automáticos están en pausa para que la app no se quede en bucle. Busca la causa en el registro de abajo, corrígela e inicia el servidor de nuevo.',
    '自动重启已暂停，以免应用无限循环。请在下面的日志中查找原因，修复后再次启动服务器。',
  ],

  // engine crash banner (watchdog gave up)
  'crash.banner': ['The engine crashed {0} times in a row', 'Движок упал {0} раз подряд', 'El motor falló {0} veces seguidas', '引擎连续 {0} 次崩溃'],
  'crash.bannerDesc': [
    'Automatic restarts stopped. You can try starting it again or check the log.',
    'Автоматические перезапуски остановлены. Можно попробовать запустить движок снова или проверить лог.',
    'Los reinicios automáticos se detuvieron. Puedes probar a iniciarlo de nuevo o revisar el registro.',
    '自动重启已停止。你可以再试一次，或查看日志。',
  ],
  'crash.restart': ['Restart engine', 'Перезапустить движок', 'Reiniciar el motor', '重启引擎'],
  'crash.viewLogs': ['View logs', 'Открыть логи', 'Ver registros', '查看日志'],
  'server.sub': [
    'Basalt runs a local server with an OpenAI-compatible API on your computer.',
    'Basalt запускает локальный сервер с OpenAI-совместимым API на вашем компьютере.',
    'Basalt ejecuta en tu equipo un servidor local con una API compatible con OpenAI.',
    'Basalt 在你的电脑上运行一个本地服务器，提供与 OpenAI 兼容的 API。',
  ],
  'server.state': ['State', 'Состояние', 'Estado', '状态'],
  'server.start': ['▶ Start server', '▶ Запустить сервер', '▶ Iniciar servidor', '▶ 启动服务器'],
  'server.stop': ['⬛ Stop', '⬛ Остановить', '⬛ Detener', '⬛ 停止'],
  'server.openConsole': ['🌐 Open the Basalt web console', '🌐 Открыть веб-консоль Basalt', '🌐 Abrir la consola web de Basalt', '🌐 打开 Basalt Web 控制台'],
  'server.noModels': [
    'No model is enabled for the server — open the "Models" tab and enable at least one.',
    'Ни одна модель не включена в сервер — откройте вкладку «Модели» и включите хотя бы одну.',
    'Ningún modelo está activado para el servidor — abre la pestaña «Modelos» y activa al menos uno.',
    '还没有为服务器启用任何模型——打开"模型"标签页并至少启用一个。',
  ],
  'server.inConfig': ['In config: {0}', 'В конфиге: {0}', 'En la config: {0}', '配置中：{0}'],
  'server.log': ['Server log', 'Журнал сервера', 'Registro del servidor', '服务器日志'],
  'server.clear': ['Clear', 'Очистить', 'Limpiar', '清除'],
  'server.logEmpty': [
    'The log is empty. Start the server — model loading logs will appear here.',
    'Журнал пуст. Запустите сервер — здесь появятся логи загрузки модели.',
    'El registro está vacío. Inicia el servidor — aquí aparecerán los registros de carga del modelo.',
    '日志为空。启动服务器——加载模型的日志将显示在这里。',
  ],
  'server.ffmpegTitle': ['FFmpeg (video)', 'FFmpeg (видео)', 'FFmpeg (vídeo)', 'FFmpeg（视频）'],
  'server.ffmpegDesc': [
    'Video input needs the FFmpeg 6-9 shared libraries beside basalt.exe; image input does not. Enable vision on a model to need them.',
    'Для видео нужны общие библиотеки FFmpeg 6-9 рядом с basalt.exe; для картинок — нет. Они понадобятся, когда включите vision у модели.',
    'La entrada de vídeo necesita las bibliotecas compartidas de FFmpeg 6-9 junto a basalt.exe; la de imágenes no. Las necesitarás al activar vision en un modelo.',
    '视频输入需要 basalt.exe 旁边的 FFmpeg 6-9 共享库；图像输入不需要。启用模型的 vision 后就会用到它们。',
  ],
  'server.ffmpegFound': ['Found: {0}', 'Найден: {0}', 'Encontrado: {0}', '已找到：{0}'],
  'server.ffmpegMissing': ['Not found — video will not work.', 'Не найден — видео работать не будет.', 'No encontrado — el vídeo no funcionará.', '未找到——视频将无法工作。'],
  'server.ffmpegInstall': ['⬇ Download FFmpeg (~90 MB)', '⬇ Скачать FFmpeg (~90 MB)', '⬇ Descargar FFmpeg (~90 MB)', '⬇ 下载 FFmpeg（约 90 MB）'],
  'server.ffmpegInstalling': ['Downloading…', 'Скачиваю…', 'Descargando…', '正在下载…'],
  'server.ffmpegDone': ['Installed successfully', 'Установлен успешно', 'Instalado correctamente', '安装成功'],
  'server.ffmpegFailed': ['Error: {0}', 'Ошибка: {0}', 'Error: {0}', '错误：{0}'],
  // LAN exposure
  'server.lanTitle': ['Local network', 'Локальная сеть', 'Red local', '局域网'],
  'server.lanToggle': ['Share on the local network', 'Открывать в локальной сети', 'Compartir en la red local', '在局域网中共享'],
  'server.lanDesc': [
    'By default the server only listens on this computer (127.0.0.1). With this option on, other devices on your network — a phone, another PC — can connect too; the engine listens on all interfaces (0.0.0.0). The first time, Windows Firewall may ask for permission: click "Allow access". Only turn this on in networks you trust.',
    'По умолчанию сервер слушает только этот компьютер (127.0.0.1). С этой опцией подключиться смогут и другие устройства в вашей сети — телефон, другой ПК; движок слушает все сетевые интерфейсы (0.0.0.0). При первом запуске брандмауэр Windows может спросить разрешение: нажмите «Разрешить доступ». Включайте только в доверенных сетях.',
    'De forma predeterminada el servidor solo escucha en este equipo (127.0.0.1). Con esta opción activada, también pueden conectarse otros dispositivos de tu red — un móvil, otro PC; el motor escucha en todas las interfaces (0.0.0.0). La primera vez, el Firewall de Windows puede pedir permiso: pulsa «Permitir el acceso». Actívalo solo en redes de confianza.',
    '默认情况下，服务器只监听本机（127.0.0.1）。开启此选项后，局域网中的其他设备——手机、另一台电脑——也可以连接；引擎会监听所有接口（0.0.0.0）。首次开启时，Windows 防火墙可能会请求许可：请点击"允许访问"。仅在可信网络中启用。',
  ],
  'server.lanRestarting': [
    'Restarting the server to apply the change…',
    'Перезапускаю сервер, чтобы применить изменение…',
    'Reiniciando el servidor para aplicar el cambio…',
    '正在重启服务器以应用更改…',
  ],
  'server.lanUrlsHint': [
    'Addresses for other devices on your network:',
    'Адреса для других устройств в вашей сети:',
    'Direcciones para otros dispositivos de tu red:',
    '局域网中其他设备的地址：',
  ],
  'server.lanNeedReady': [
    'The addresses will appear here once the server is ready.',
    'Адреса появятся здесь, когда сервер будет готов.',
    'Las direcciones aparecerán aquí cuando el servidor esté listo.',
    '服务器就绪后，地址将显示在这里。',
  ],
  'server.lanShared': ['shared on LAN', 'открыт в LAN', 'compartido en LAN', '已共享到局域网'],
  'server.lanSharedHint': [
    'The engine listens on all network interfaces: other devices on your local network can reach the server with the API key.',
    'Движок слушает все сетевые интерфейсы: другие устройства в вашей локальной сети могут подключиться к серверу с API-ключом.',
    'El motor escucha en todas las interfaces de red: otros dispositivos de tu red local pueden alcanzar el servidor con la clave de API.',
    '引擎监听所有网络接口：局域网中的其他设备可以使用 API 密钥访问服务器。',
  ],
  'server.lanFirewallHint': [
    'Other devices can\'t connect? Check the firewall',
    'Другие устройства не могут подключиться? Проверьте файрвол',
    '¿Otros dispositivos no pueden conectarse? Revisa el firewall',
    '其他设备无法连接？请检查防火墙',
  ],
  'server.lanFirewallDesc': [
    'The system firewall may block incoming connections to the port. Allow it once with the command below — copy it and run it in a terminal (Windows: PowerShell as administrator; Linux: any terminal with sudo).',
    'Системный файрвол может блокировать входящие подключения к порту. Разрешите его одной командой ниже — скопируйте и выполните в терминале (Windows: PowerShell от администратора; Linux: любой терминал с sudo).',
    'El firewall del sistema puede bloquear las conexiones entrantes al puerto. Permítelo una vez con el comando de abajo: cópialo y ejecútalo en una terminal (Windows: PowerShell como administrador; Linux: cualquier terminal con sudo).',
    '系统防火墙可能会阻止对端口的传入连接。请用下面的命令放行一次——复制并在终端中运行（Windows：以管理员身份打开 PowerShell；Linux：任何可使用 sudo 的终端）。',
  ],
  'server.lanKeyHint': ['API key for the server:', 'API-ключ сервера:', 'Clave de API del servidor:', '服务器 API 密钥：'],
  'server.lanKeyShow': ['Show', 'Показать', 'Mostrar', '显示'],
  'server.lanKeyHide': ['Hide', 'Скрыть', 'Ocultar', '隐藏'],
  'server.lanKeyNew': ['New key', 'Новый ключ', 'Clave nueva', '新密钥'],
  'server.lanKeyNote': [
    'Everything that calls the API (/v1/*) must send this key — phones, other PCs, and integrations on this computer (the snippets on the "Integrations" tab already include it). The embedded console receives the key automatically; if you open the console in an external browser, paste the key there once. After "New key" the old key stops working.',
    'Всё, что ходит в API (/v1/*), должно передавать этот ключ — телефоны, другие ПК и интеграции на этом компьютере (сниппеты на вкладке «Интеграции» уже содержат его). Встроенная консоль получает ключ автоматически; если откроешь консоль во внешнем браузере — вставишь ключ там один раз. После «Новый ключ» старый перестаёт действовать.',
    'Todo lo que llame a la API (/v1/*) debe enviar esta clave — móviles, otros PCs e integraciones en este equipo (los fragmentos de la pestaña «Integraciones» ya la incluyen). La consola integrada recibe la clave automáticamente; si abres la consola en un navegador externo, pega la clave allí una vez. Después de «Clave nueva», la anterior deja de funcionar.',
    '所有调用 API（/v1/*）的程序都必须发送此密钥——手机、其他电脑以及本机的集成（"集成"标签页中的代码片段已包含它）。内置控制台会自动获得密钥；如果在外部浏览器中打开控制台，请在那里粘贴一次密钥。点击"新密钥"后，旧密钥将失效。',
  ],

  // engine benchmark
  'server.benchTitle': ['Benchmark', 'Тест скорости', 'Prueba de rendimiento', '基准测试'],
  'server.benchDesc': [
    'Runs the same fixed workload for the selected duration and averages the results: decode speed, time to first token and GPU temperature.',
    'Запускает фиксированную нагрузку на выбранное время и усредняет результаты: скорость декода, время до первого токена и температуру видеокарты.',
    'Ejecuta la misma carga fija durante la duración elegida y promedia los resultados: velocidad de decodificación, tiempo hasta el primer token y temperatura de la GPU.',
    '在选定时间内运行固定的负载任务并汇总结果：解码速度、首 token 时间和 GPU 温度。',
  ],
  'server.benchRun': ['⚡ Run benchmark', '⚡ Запустить тест', '⚡ Ejecutar la prueba', '⚡ 运行基准测试'],
  'server.benchRunning': ['Running…', 'Выполняется…', 'Ejecutando…', '正在运行…'],
  'server.benchSpeed': ['tokens per second', 'токенов в секунду', 'tokens por segundo', '每秒 token 数'],
  'server.benchFirstToken': ['time to first token', 'время до первого токена', 'tiempo hasta el primer token', '首 token 时间'],
  'server.benchDetail': [
    '{0} tokens per run · {1} runs · {2} s total',
    '{0} токенов за прогон · прогонов: {1} · всего {2} с',
    '{0} tokens por ejecución · {1} ejecuciones · {2} s en total',
    '每次运行 {0} tokens · 运行 {1} 次 · 共 {2} 秒',
  ],
  'server.benchDur30s': ['30 s', '30 с', '30 s', '30 秒'],
  'server.benchDur2m': ['2 min', '2 мин', '2 min', '2 分钟'],
  'server.benchDur5m': ['5 min', '5 мин', '5 min', '5 分钟'],
  'server.benchProgress': [
    '{0} runs · {1} s · GPU {2} °C · {3} tok/s',
    '{0} прогонов · {1} с · GPU {2} °C · {3} tok/s',
    '{0} ejecuciones · {1} s · GPU {2} °C · {3} tok/s',
    '{0} 次运行 · {1} 秒 · GPU {2} °C · {3} tok/s',
  ],
  'server.benchCancel': ['Stop', 'Остановить', 'Detener', '停止'],
  'server.benchCancelled': ['Stopped early.', 'Остановлено досрочно.', 'Detenido antes de tiempo.', '提前停止。'],
  'server.benchTemp': [
    'GPU temperature min / avg / max',
    'температура GPU: мин / средн / макс',
    'temperatura de la GPU: mín / prom / máx',
    'GPU 温度：最低 / 平均 / 最高',
  ],
  'server.benchHw': [
    '{0} · peak power {1} W',
    '{0} · пиковая мощность {1} Вт',
    '{0} · potencia máxima {1} W',
    '{0} · 峰值功耗 {1} W',
  ],
  'server.benchHot': [
    'GPU reached {0} °C — make sure cooling is adequate for long sessions',
    'Видеокарта нагрелась до {0} °C — проверьте охлаждение для длинных сессий',
    'La GPU alcanzó {0} °C — compruebe la refrigeración para sesiones largas',
    'GPU 达到 {0} °C——请确认长时间运行时散热充足',
  ],
  'server.benchThrottled': [
    'GPU throttled during {0} samples — it hit its power or temperature limit',
    'GPU троттлила в {0} отсчётах — упёрлась в лимит мощности или температуры',
    'La GPU se limitó en {0} muestras — alcanzó su límite de potencia o temperatura',
    'GPU 在 {0} 次采样中降频——触及功耗或温度限制',
  ],
  // server: benchmark history (recent runs + delta against the previous one)
  'server.benchHistory': ['Recent runs', 'Последние прогоны', 'Ejecuciones recientes', '最近的成绩'],
  'server.benchHistoryClear': ['Clear history', 'Очистить историю', 'Borrar historial', '清除记录'],
  'server.benchDelta': [
    '{0}% vs previous run',
    '{0}% к предыдущему прогону',
    '{0}% vs la ejecución anterior',
    '较上次 {0}%',
  ],

  // server: memory layout (what lives in VRAM vs system RAM)
  'server.memTitle': ['Memory layout', 'Раскладка памяти', 'Distribución de memoria', '内存布局'],
  'server.memVram': [
    'VRAM used by the engine',
    'VRAM, занятая движком',
    'VRAM usada por el motor',
    '引擎占用的 VRAM',
  ],
  'server.memRam': [
    'MoE experts in RAM',
    'MoE-эксперты в RAM',
    'Expertos MoE en la RAM',
    'RAM 中的 MoE 专家',
  ],
  'server.memKv': [
    'KV cache quantization',
    'Квантование KV-кэша',
    'Cuantización de la caché KV',
    'KV 缓存量化',
  ],
  'server.memVerdictFull': [
    'Model fits entirely in VRAM',
    'Модель полностью помещается в VRAM',
    'El modelo cabe entero en la VRAM',
    '模型完全放得进 VRAM',
  ],
  'server.memVerdictPartial': [
    '{0} GiB of model experts live in RAM — works, slower than full VRAM',
    '{0} GiB экспертов модели живут в RAM — работает, но медленнее, чем полностью в VRAM',
    '{0} GiB de expertos del modelo viven en la RAM: funciona, pero más lento que en VRAM completa',
    '{0} GiB 的模型专家位于 RAM——能工作，但比完全在 VRAM 慢',
  ],
  'server.memSpill': [
    'The engine reported a memory spill: {0}',
    'Движок сообщил о выгрузке памяти: {0}',
    'El motor informó de un derrame de memoria: {0}',
    '引擎报告了内存溢出：{0}',
  ],

  // settings
  'settings.title': ['Settings', 'Настройки', 'Ajustes', '设置'],
  'settings.sub': ['Folders, port and app behaviour.', 'Папки, порт и поведение приложения.', 'Carpetas, puerto y comportamiento de la app.', '文件夹、端口和应用行为。'],
  'settings.folders': ['Folders', 'Папки', 'Carpetas', '文件夹'],
  'settings.engineDir': [
    'Basalt engine folder (executable, config, Python environment)',
    'Папка движка Basalt (исполняемый файл, конфиг, Python-окружение)',
    'Carpeta del motor Basalt (ejecutable, config, entorno Python)',
    'Basalt 引擎文件夹（可执行文件、配置、Python 环境）',
  ],
  'settings.modelsDir': [
    'Models folder (.basalt files, tens of gigabytes — pick a disk with free space)',
    'Папка моделей (файлы .basalt, десятки гигабайт — выбирайте диск с запасом места)',
    'Carpeta de modelos (archivos .basalt, decenas de gigabytes — elige un disco con espacio libre)',
    '模型文件夹（.basalt 文件，数十 GB——请选择空间充足的磁盘）',
  ],
  'settings.serverSection': ['Server', 'Сервер', 'Servidor', '服务器'],
  'settings.port': ['Port (http://127.0.0.1:PORT)', 'Порт (http://127.0.0.1:ПОРТ)', 'Puerto (http://127.0.0.1:PUERTO)', '端口（http://127.0.0.1:端口）'],
  'settings.portNote': [
    'If the server is already running, change the port, then restart the server on the "Server" tab.',
    'Если сервер уже запущен, измените порт, затем перезапустите сервер на вкладке «Сервер».',
    'Si el servidor ya está en ejecución, cambia el puerto y luego reinicia el servidor en la pestaña «Servidor».',
    '如果服务器正在运行，请先更改端口，然后在"服务器"标签页重启服务器。',
  ],
  'settings.save': ['Save', 'Сохранить', 'Guardar', '保存'],
  'settings.saved': ['Saved', 'Сохранено', 'Guardado', '已保存'],
  'settings.portError': ['Invalid port', 'Некорректный порт', 'Puerto no válido', '端口无效'],
  'settings.maxRunning': ['Max parallel requests (1–64)', 'Параллельных запросов (1–64)', 'Peticiones paralelas máx. (1–64)', '最大并行请求数（1–64）'],
  'settings.maxRunningNote': [
    'How many requests the engine runs at once; the rest queue up. More parallel requests cost more GPU memory — batch sizes are fixed when the server starts. Applies after the next server restart.',
    'Сколько запросов движок выполняет одновременно, остальные ждут в очереди. Больше параллельных запросов — больше памяти на GPU: размеры батчей фиксируются при запуске сервера. Вступит в силу после следующего перезапуска сервера.',
    'Cuántas peticiones ejecuta el motor a la vez; el resto se encolan. Más peticiones paralelas cuestan más memoria de GPU — los tamaños de lote se fijan al iniciar el servidor. Se aplica tras el próximo reinicio del servidor.',
    '引擎同时运行多少个请求，其余排队等待。并行请求越多，占用的 GPU 内存越多——批大小在服务器启动时固定。下次重启服务器后生效。',
  ],
  'settings.maxRunningError': [
    'Max parallel requests must be a whole number from 1 to 64',
    'Число параллельных запросов должно быть целым от 1 до 64',
    'El máximo de peticiones paralelas debe ser un número entero entre 1 y 64',
    '最大并行请求数必须是 1 到 64 的整数',
  ],
  'settings.about': ['About the app', 'О приложении', 'Acerca de la app', '关于应用'],
  'settings.changelogBtn': ['Changelog', 'Ченджлог', 'Registro de cambios', '更新日志'],
  'settings.changelogTitle': ['All releases', 'Все релизы', 'Todos los lanzamientos', '全部版本'],
  'settings.aboutText': [
    '<b>Basalt Hub</b> is an independent shell for the <a href="https://github.com/jesdga95/basalt">Basalt</a> local inference engine (MIT). The app is not affiliated with the engine authors; the name is used to describe compatibility. The engine and models are downloaded from official sources (GitHub, Hugging Face) and are subject to their licenses.<br/>The engine requires an NVIDIA Blackwell GPU (RTX 50 series) and driver R580+. All processing happens directly on your computer.',
    '<b>Basalt Hub</b> — независимая оболочка для движка локального вывода <a href="https://github.com/jesdga95/basalt">Basalt</a> (MIT). Приложение не аффилировано с авторами движка; название используется для описания совместимости. Движок и модели скачиваются с официальных источников (GitHub, Hugging Face) и подпадают под их лицензии.<br/>Движок требует видеокарту NVIDIA Blackwell (RTX 50-й серии) и драйвер R580+. Всё общение идёт напрямую с вашим компьютером.',
    '<b>Basalt Hub</b> es un cliente independiente para el motor de inferencia local <a href="https://github.com/jesdga95/basalt">Basalt</a> (MIT). La app no está afiliada a los autores del motor; el nombre se usa para describir la compatibilidad. El motor y los modelos se descargan de fuentes oficiales (GitHub, Hugging Face) y se rigen por sus licencias.<br/>El motor requiere una GPU NVIDIA Blackwell (series RTX 50) y controlador R580+. Todo el procesamiento se realiza directamente en tu equipo.',
    '<b>Basalt Hub</b> 是 <a href="https://github.com/jesdga95/basalt">Basalt</a> 本地推理引擎（MIT）的独立外壳。本应用与引擎作者无关联；该名称仅用于描述兼容性。引擎和模型从官方来源（GitHub、Hugging Face）下载，并受其许可证约束。<br/>引擎需要 NVIDIA Blackwell GPU（RTX 50 系列）和 R580+ 驱动。所有处理都直接在你的电脑上进行。',
  ],

  // integrations
  'integrations.title': ['Integrations', 'Интеграции', 'Integraciones', '集成'],
  'integrations.sub': [
    'Connect your local Basalt models to other apps: opencode, Cline, Continue, Cursor, SillyTavern and any OpenAI-compatible client.',
    'Подключите локальные модели Basalt к другим приложениям: opencode, Cline, Continue, Cursor, SillyTavern и любому OpenAI-совместимому клиенту.',
    'Conecta tus modelos locales de Basalt a otras apps: opencode, Cline, Continue, Cursor, SillyTavern y cualquier cliente compatible con OpenAI.',
    '将本地 Basalt 模型连接到你其他应用：opencode、Cline、Continue、Cursor、SillyTavern 以及任何兼容 OpenAI 的客户端。',
  ],
  'integrations.server': ['Local server', 'Локальный сервер', 'Servidor local', '本地服务器'],
  'integrations.copy': ['Copy', 'Копировать', 'Copiar', '复制'],
  'integrations.modelsList': ['Models: {0}', 'Модели: {0}', 'Modelos: {0}', '模型：{0}'],
  'integrations.lanNote': [
    'From other devices on your network (LAN sharing is on):',
    'С других устройств в вашей сети (открытие в локальную сеть включено):',
    'Desde otros dispositivos de tu red (el acceso por red local está activado):',
    '来自局域网中其他设备（已开启局域网共享）：',
  ],
  'integrations.needServer': ['Start the server first — the apps connect to it while it is running.', 'Сначала запустите сервер — приложения подключаются к нему, пока он работает.', 'Inicia primero el servidor — las apps se conectan a él mientras está en ejecución.', '请先启动服务器——应用会在服务器运行期间连接它。'],
  'integrations.noModels': ['No model is enabled yet — open the "Models" tab and enable one.', 'Ни одна модель ещё не включена — откройте вкладку «Модели» и включите одну.', 'Todavía no hay ningún modelo activado — abre la pestaña «Modelos» y activa uno.', '还没有启用任何模型——打开"模型"标签页并启用一个。'],
  'integrations.apply': ['Apply to opencode config', 'Применить к конфигу opencode', 'Aplicar a la config de opencode', '应用到 opencode 配置'],
  'integrations.openConfig': ['Open config', 'Открыть конфиг', 'Abrir config', '打开配置'],
  'integrations.applyOk': ['Written to {0}. Restart opencode (or run /models) to see the local models.', 'Записано в {0}. Перезапустите opencode (или выполните /models), чтобы увидеть локальные модели.', 'Escrito en {0}. Reinicia opencode (o ejecuta /models) para ver los modelos locales.', '已写入 {0}。重启 opencode（或运行 /models）即可看到本地模型。'],
  'integrations.opencodeDesc': [
    'Adds a "basalt" provider pointing at the local server in the current opencode schema. Existing keys are kept, models you added by hand stay, and old V1 blocks are migrated.',
    'Добавляет провайдера «basalt» в актуальной схеме opencode. Существующие ключи сохраняются, вручную добавленные модели остаются, старые V1-блоки мигрируют.',
    'Añade un proveedor «basalt» con el esquema actual de opencode. Las claves existentes se conservan, los modelos añadidos manualmente quedan y los bloques V1 antiguos se migran.',
    '按 opencode 当前模式添加指向本地服务器的 "basalt" 提供商。现有键保留、手动添加的模型保留、旧 V1 块自动迁移。',
  ],
  'integrations.opencodeParseError': [
    'The opencode config file exists but is not valid JSON. Fix it first — Basalt Hub did not touch it.',
    'Файл конфига opencode существует, но это не валидный JSON. Сначала поправьте его — Basalt Hub его не трогал.',
    'El archivo de config de opencode existe pero no es JSON válido. Corríjelo primero: Basalt Hub no lo ha tocado.',
    '配置文件 opencode 存在，但不是有效的 JSON。请先修复它——Basalt Hub 没有改动它。',
  ],
  'integrations.opencodeUsage': [
    'In opencode, use the models: {0} (for example, set "model" in the config or pick it via /models).',
    'В opencode используйте модели: {0} (например, укажите «model» в конфиге или выберите через /models).',
    'En opencode, usa los modelos: {0} (por ejemplo, define «model» en la config o elige uno con /models).',
    '在 opencode 中，使用这些模型：{0}（例如在配置中设置 "model"，或通过 /models 选择）。',
  ],
  'integrations.others': ['Other apps', 'Другие приложения', 'Otras apps', '其他应用'],
  'integrations.othersWebui': [
    'Open WebUI / any OpenAI-compatible client',
    'Open WebUI / любой OpenAI-совместимый клиент',
    'Open WebUI / cualquier cliente compatible con OpenAI',
    'Open WebUI / 任何兼容 OpenAI 的客户端',
  ],
  'integrations.sillyDesc': [
    'API: Chat Completion (OpenAI), Server URL: {0}. Add the model alias manually in the model list.',
    'API: Chat Completion (OpenAI), Server URL: {0}. Алиас модели добавьте вручную в списке моделей.',
    'API: Chat Completion (OpenAI), Server URL: {0}. Añade el alias del modelo manualmente en la lista de modelos.',
    'API：Chat Completion（OpenAI），Server URL：{0}。在模型列表中手动添加模型别名。',
  ],
  'integrations.genericDesc': [
    'Use the Base URL {0} and the model alias from the list above. The server also exposes /v1/models for automatic model discovery.',
    'Используйте Base URL {0} и алиас модели из списка выше. Сервер также отдаёт /v1/models для автоматического обнаружения моделей.',
    'Usa el Base URL {0} y el alias del modelo de la lista anterior. El servidor también expone /v1/models para el descubrimiento automático de modelos.',
    '使用上面的 Base URL {0} 和模型别名。服务器还提供 /v1/models 用于自动发现模型。',
  ],

  // integrations — editor cards (Cline / Continue / Cursor)
  'integrations.endpoint': [
    'Connection values:',
    'Значения для подключения:',
    'Valores de conexión:',
    '连接参数：',
  ],
  'integrations.copyKey': ['Copy key', 'Копировать ключ', 'Copiar clave', '复制密钥'],
  'integrations.copied': ['Copied', 'Скопировано', 'Copiado', '已复制'],
  'integrations.copyConfig': ['Copy config', 'Копировать конфиг', 'Copiar config', '复制配置'],
  'integrations.keyNotNeeded': [
    'No key needed — the local server does not check it. If the client insists on a key, any string works (e.g. basalt).',
    'Ключ не нужен — локальный сервер его не проверяет. Если клиент требует ключ, подойдёт любая строка (например, basalt).',
    'No se necesita clave — el servidor local no la comprueba. Si el cliente la exige, sirve cualquier cadena (p. ej. basalt).',
    '无需密钥——本地服务器不会检查。如果客户端必填密钥，任意字符串即可（例如 basalt）。',
  ],
  'integrations.keyPending': [
    'With LAN sharing on, the engine requires a key — the app generates it automatically; find it on the "Server" tab.',
    'При открытом доступе в локальную сеть движок требует ключ — приложение создаёт его автоматически; смотрите на вкладке «Сервер».',
    'Con el acceso por red local activado, el motor exige una clave — la app la genera automáticamente; la encontrarás en la pestaña «Servidor».',
    '开启局域网共享后，引擎需要密钥——应用会自动生成；请在"服务器"标签页查看。',
  ],
  'integrations.cline.desc': [
    'AI coding agent for VS Code — set up through the extension UI, no config file.',
    'ИИ-агент для кода в VS Code — настраивается через интерфейс расширения, без файла конфигурации.',
    'Agente de código con IA para VS Code — se configura desde la interfaz de la extensión, sin archivo de configuración.',
    'VS Code 中的 AI 编码智能体——通过扩展界面配置，无需配置文件。',
  ],
  'integrations.cline.step1': [
    'Install Cline from the VS Code marketplace and open it.',
    'Установите Cline из маркетплейса VS Code и откройте его.',
    'Instala Cline desde el marketplace de VS Code y ábrelo.',
    '从 VS Code 市场安装 Cline 并打开。',
  ],
  'integrations.cline.step2': [
    'In the extension settings, set API Provider to "OpenAI Compatible".',
    'В настройках расширения выберите API Provider «OpenAI Compatible».',
    'En los ajustes de la extensión, elige API Provider «OpenAI Compatible».',
    '在扩展设置中将 API Provider 设为 "OpenAI Compatible"。',
  ],
  'integrations.cline.step3': [
    'Paste the values below, then click Save (Verify checks the connection).',
    'Вставьте значения ниже и нажмите Save (Verify проверит соединение).',
    'Pega los valores de abajo y pulsa Save (Verify comprueba la conexión).',
    '粘贴下方的值，然后点击 Save（Verify 会检查连接）。',
  ],
  'integrations.cline.roo': [
    'Roo Code (a Cline fork) uses the same settings.',
    'Roo Code (форк Cline) настраивается так же.',
    'Roo Code (un fork de Cline) se configura igual.',
    'Roo Code（Cline 的分支）设置方法相同。',
  ],
  'integrations.continue.desc': [
    'Chat and autocomplete in VS Code / JetBrains — set up via the ~/.continue/config.yaml file.',
    'Чат и автодополнение в VS Code / JetBrains — настраивается файлом ~/.continue/config.yaml.',
    'Chat y autocompletado en VS Code / JetBrains — se configura con el archivo ~/.continue/config.yaml.',
    'VS Code / JetBrains 中的聊天与自动补全——通过 ~/.continue/config.yaml 文件配置。',
  ],
  'integrations.continue.step1': [
    'Install the Continue extension.',
    'Установите расширение Continue.',
    'Instala la extensión Continue.',
    '安装 Continue 扩展。',
  ],
  'integrations.continue.step2': [
    'Open or create ~/.continue/config.yaml and paste the snippet below.',
    'Откройте или создайте ~/.continue/config.yaml и вставьте сниппет ниже.',
    'Abre o crea ~/.continue/config.yaml y pega el fragmento de abajo.',
    '打开或创建 ~/.continue/config.yaml，粘贴下方的代码片段。',
  ],
  'integrations.continue.step3': [
    'Reload the IDE and pick the model in Continue\'s chat.',
    'Перезагрузите IDE и выберите модель в чате Continue.',
    'Recarga el IDE y elige el modelo en el chat de Continue.',
    '重新加载 IDE，并在 Continue 聊天中选择模型。',
  ],
  'integrations.continue.merge': [
    'If the file already exists, add the model entry to its models list instead of replacing the file.',
    'Если файл уже есть — добавьте запись модели в его список models, не заменяя файл целиком.',
    'Si el archivo ya existe, añade la entrada del modelo a su lista models en vez de sustituirlo.',
    '如果文件已存在，请把模型条目加入其 models 列表，而不是替换整个文件。',
  ],
  'integrations.cursor.desc': [
    'Route Cursor\'s chat through the local server: Settings → Models.',
    'Подключите чат Cursor к локальному серверу: Settings → Models.',
    'Conecta el chat de Cursor al servidor local: Settings → Models.',
    '将 Cursor 聊天连接到本地服务器：Settings → Models。',
  ],
  'integrations.cursor.step1': [
    'Open Cursor Settings and go to the Models section.',
    'Откройте настройки Cursor и перейдите к разделу Models.',
    'Abre los ajustes de Cursor y ve a la sección Models.',
    '打开 Cursor 设置，进入 Models 部分。',
  ],
  'integrations.cursor.step2': [
    'Enter the key below in "OpenAI API Key", enable "Override OpenAI Base URL" and set the address below.',
    'Вставьте ключ ниже в «OpenAI API Key», включите «Override OpenAI Base URL» и укажите адрес ниже.',
    'Pega la clave de abajo en «OpenAI API Key», activa «Override OpenAI Base URL» y pon la dirección de abajo.',
    '在「OpenAI API Key」中填入下方密钥，启用「Override OpenAI Base URL」并填写下方地址。',
  ],
  'integrations.cursor.step3': [
    'Add the model name to the list on the Models page and select it in Chat.',
    'Добавьте имя модели в список на странице Models и выберите её в чате.',
    'Añade el nombre del modelo a la lista en la página Models y eligelo en el chat.',
    '在 Models 页面将模型名加入列表，并在聊天中选择它。',
  ],
  'integrations.cursor.note': [
    'The override applies to Chat and Agent; Tab autocomplete keeps using Cursor\'s own models. Turn the override off to go back to Cursor\'s models.',
    'Оверрайд действует для чата и агента; автодополнение Tab продолжает работать на моделях Cursor. Чтобы вернуться к моделям Cursor, выключите оверрайд.',
    'El override afecta a Chat y Agent; el autocompletado Tab sigue usando los modelos de Cursor. Desactiva el override para volver a los modelos de Cursor.',
    '覆盖设置适用于 Chat 和 Agent；Tab 自动补全仍使用 Cursor 自己的模型。关闭覆盖即可回到 Cursor 模型。',
  ],

  // help
  'help.title': ['How to use the app', 'Как пользоваться приложением', 'Cómo usar la app', '如何使用应用'],
  'help.sub': [
    'A step-by-step guide for new users. All you need is four steps.',
    'Пошаговая инструкция для новых пользователей. Всё, что нужно — четыре шага.',
    'Una guía paso a paso para usuarios nuevos. Solo necesitas cuatro pasos.',
    '面向新用户的分步指南。只需四步。',
  ],
  'help.step1': ['Step 1. Install the engine', 'Шаг 1. Установите движок', 'Paso 1. Instala el motor', '第 1 步：安装引擎'],
  'help.step1Text': [
    'Open the <b>"Setup"</b> tab and click <b>"⬇ Install Basalt"</b>. The app downloads the latest engine release from GitHub, unpacks it and creates the Python environment. This takes a few minutes and only needs to be done once. After installing, click <b>"🔍 Check readiness"</b> — it verifies the GPU, driver (R580+), cuBLAS 13, the Python environment and FFmpeg, one line per item.',
    'Откройте вкладку <b>«Установка»</b> и нажмите <b>«⬇ Установить Basalt»</b>. Приложение само скачает последний релиз движка с GitHub, распакует его и создаст Python-окружение. Это занимает несколько минут и нужно сделать только один раз. После установки нажмите <b>«🔍 Проверить готовность»</b> — она проверит видеокарту, драйвер (R580+), cuBLAS 13, Python-окружение и FFmpeg, по одной строке на каждый пункт.',
    'Abre la pestaña <b>«Instalación»</b> y pulsa <b>«⬇ Instalar Basalt»</b>. La app descarga la última versión del motor desde GitHub, la descomprime y crea el entorno Python. Esto tarda unos minutos y solo se hace una vez. Tras instalar, pulsa <b>«🔍 Comprobar preparación»</b> — comprueba la GPU, el controlador (R580+), cuBLAS 13, el entorno Python y FFmpeg, una línea por elemento.',
    '打开<b>"安装"</b>标签页，点击<b>"⬇ 安装 Basalt"</b>。应用会从 GitHub 下载最新版引擎，解压并创建 Python 环境。这需要几分钟，只需执行一次。安装后点击<b>"🔍 检查就绪状态"</b>——它会检查 GPU、驱动（R580+）、cuBLAS 13、Python 环境和 FFmpeg，每项一行。',
  ],
  'help.step2': ['Step 2. Download a model', 'Шаг 2. Скачайте модель', 'Paso 2. Descarga un modelo', '第 2 步：下载模型'],
  'help.step2Text': [
    'Open the <b>"Models"</b> tab. <b>Qwen4-35B-A3B</b> with the NVFP4 pack (marked "recommended", ~32 GB) is the best start — it works well even on 12–16 GB GPUs. Select a pack with the radio button and click <b>"⬇ Download"</b>. Downloads come straight from Hugging Face; if the connection drops you can cancel and resume later — the file continues from the same place.',
    'Откройте вкладку <b>«Модели»</b>. Для начала лучше всего подойдёт <b>Qwen4-35B-A3B</b> с упаковкой NVFP4 (помечена «рекомендуем», ~32 GB) — она хорошо работает даже на видеокартах 12–16 GB. Выберите упаковку точкой и нажмите <b>«⬇ Скачать»</b>. Скачивание идёт прямо с Hugging Face; при обрыве связи можно прервать и продолжить позже — файл докачается с того же места.',
    'Abre la pestaña <b>«Modelos»</b>. <b>Qwen4-35B-A3B</b> con el paquete NVFP4 (marcado como «recomendado», ~32 GB) es el mejor comienzo — funciona bien incluso con GPU de 12–16 GB. Elige un paquete con el botón de opción y pulsa <b>«⬇ Descargar»</b>. Las descargas vienen directamente de Hugging Face; si se corta la conexión puedes cancelar y reanudar más tarde — el archivo continúa desde el mismo punto.',
    '打开<b>"模型"</b>标签页。<b>Qwen4-35B-A3B</b> 搭配 NVFP4 包（标记为"推荐"，约 32 GB）是最佳入门选择——即使在 12–16 GB 显卡上也能流畅运行。用单选按钮选择版本包，然后点击<b>"⬇ 下载"</b>。下载直接来自 Hugging Face；如果连接中断，可以取消并稍后继续——文件会从断点续传。',
  ],
  'help.step3': ['Step 3. Enable the model and start the server', 'Шаг 3. Включите модель и запустите сервер', 'Paso 3. Activa el modelo e inicia el servidor', '第 3 步：启用模型并启动服务器'],
  'help.step3Text': [
    'On the downloaded model click <b>"▶ Enable in server"</b> and confirm (alias, int8 KV cache and 8192 context — the defaults suit almost everyone). Then open the <b>"Server"</b> tab and click <b>"▶ Start server"</b>. The engine loads the model — this takes from tens of seconds to a couple of minutes (depends on your disk and VRAM). The indicator at the bottom left shows when the server is "Ready".',
    'У скачанной модели нажмите <b>«▶ Включить в сервер»</b> и подтвердите (алиас, KV-кэш int8 и контекст 8192 — значения по умолчанию подходят почти всем). Затем откройте вкладку <b>«Сервер»</b> и нажмите <b>«▶ Запустить сервер»</b>. Движок загрузит модель — это займёт от десятков секунд до пары минут (зависит от диска и видеопамяти). Индикатор внизу слева покажет, когда сервер станет «Готов».',
    'En el modelo descargado pulsa <b>«▶ Activar en el servidor»</b> y confirma (alias, caché KV int8 y contexto 8192 — los valores predeterminados sirven para casi todos). Luego abre la pestaña <b>«Servidor»</b> y pulsa <b>«▶ Iniciar servidor»</b>. El motor cargará el modelo — esto tarda desde decenas de segundos hasta un par de minutos (depende de tu disco y VRAM). El indicador abajo a la izquierda muestra cuándo el servidor está «Listo».',
    '在已下载的模型上点击<b>"▶ 在服务器中启用"</b>并确认（别名、int8 KV 缓存、8192 上下文——默认值适合几乎所有人）。然后打开<b>"服务器"</b>标签页，点击<b>"▶ 启动服务器"</b>。引擎会加载模型——这需要几十秒到两三分钟（取决于你的磁盘和 VRAM）。左下角的指示器会显示服务器何时"就绪"。',
  ],
  'help.step4': ['Step 4. Chat', 'Шаг 4. Общайтесь', 'Paso 4. Chatea', '第 4 步：聊天'],
  'help.step4Text': [
    'Open the <b>"Chat"</b> tab, pick the model in the top list and write messages. Enter sends, Shift+Enter makes a new line. The "Parameters" button opens settings: temperature (creativity), max tokens (answer length) and "reasoning" (the model thinks before answering — slower but more accurate on hard tasks). All conversations are kept in the list on the left.',
    'Откройте вкладку <b>«Чат»</b>, выберите модель в списке сверху и пишите сообщения. Enter — отправить, Shift+Enter — новая строка. Кнопка «Параметры» открывает настройки: temperature (креативность), максимум токенов (длина ответа) и «размышление» (модель думает перед ответом — медленнее, но точнее на сложных задачах). Все диалоги сохраняются в списке слева.',
    'Abre la pestaña <b>«Chat»</b>, elige el modelo en la lista de arriba y escribe mensajes. Enter envía, Shift+Enter hace una nueva línea. El botón «Parámetros» abre los ajustes: temperature (creatividad), tokens máx. (longitud de la respuesta) y «razonamiento» (el modelo piensa antes de responder — más lento pero más preciso en tareas difíciles). Todas las conversaciones se guardan en la lista de la izquierda.',
    '打开<b>"聊天"</b>标签页，在顶部列表中选择模型并编写消息。Enter 发送，Shift+Enter 换行。"参数"按钮会打开设置：temperature（创意度）、最大 token 数（回答长度）和"推理"（模型在回答前思考——更慢，但在困难任务上更准确）。所有对话都保存在左侧列表中。',
  ],
  'help.faq': ['Frequently asked questions', 'Частые вопросы и решения', 'Preguntas frecuentes', '常见问题'],
  'help.faq1': ['The server does not start / stays on "Loading model…" for a long time', 'Сервер не запускается / долго «Загрузка модели…»', 'El servidor no se inicia / se queda mucho tiempo en «Cargando modelo…»', '服务器无法启动 / 长时间停留在"加载模型…"'],
  'help.faq1Text': [
    'Open the "Server" tab and look at the log — it shows what is happening. Often it helps to just wait for the loading to finish (a big model on a slow disk takes minutes), and to check free disk space and memory. Run "🔍 Check readiness" on the "Setup" tab — it names the missing pieces.',
    'Откройте вкладку «Сервер» и посмотрите журнал — там видно, что происходит. Часто помогает: дождаться окончания загрузки (большая модель на медленном диске грузится минутами), проверить свободное место на диске и память. Запустите «🔍 Проверить готовность» на вкладке «Установка» — она назовёт недостающие компоненты.',
    'Abre la pestaña «Servidor» y mira el registro — ahí se ve qué está pasando. A menudo ayuda simplemente esperar a que termine la carga (un modelo grande en un disco lento tarda minutos) y comprobar el espacio libre en disco y la memoria. Ejecuta «🔍 Comprobar preparación» en la pestaña «Instalación» — indicará qué falta.',
    '打开"服务器"标签页查看日志——可以看到正在发生什么。通常只需等待加载完成（大模型在慢速磁盘上需要几分钟），并检查磁盘空间和内存。在"安装"标签页运行"🔍 检查就绪状态"——它会指出缺失的组件。',
  ],
  'help.faq2': ['Not enough video memory', 'Мало видеопамяти', 'Falta memoria de vídeo', '显存不足'],
  'help.faq2Text': [
    'MoE models (marked "MoE", e.g. Qwen4-35B-A3B) work even with limited VRAM: experts that do not fit into video memory automatically move to system RAM. It is slower, but everything works. You can also lower "max context" when enabling the model for the server.',
    'MoE-модели (помечены значком «MoE», например Qwen4-35B-A3B) работают и при нехватке VRAM: эксперты, которые не влезли в видеопамять, автоматически уходят в оперативку. Скорость при этом ниже, но всё работает. Также уменьшите «максимальный контекст» при включении модели в сервер.',
    'Los modelos MoE (marcados como «MoE», p. ej. Qwen4-35B-A3B) funcionan incluso con VRAM limitada: los expertos que no caben en la memoria de vídeo pasan automáticamente a la RAM del sistema. Es más lento, pero todo funciona. También puedes reducir el «contexto máximo» al activar el modelo para el servidor.',
    'MoE 模型（标记为"MoE"，例如 Qwen4-35B-A3B）即使在 VRAM 不足时也能运行：放不进显存的专家会自动移到系统内存。速度会变慢，但一切正常。也可以在为服务器启用模型时调低"最大上下文"。',
  ],
  'help.faq3': ['Windows shows "SmartScreen" warning', 'Windows показывает «SmartScreen недоступен»', 'Windows muestra un aviso de «SmartScreen»', 'Windows 显示"SmartScreen"警告'],
  'help.faq3Text': [
    'The installer has no paid code signing certificate — that is normal for most independent open-source software. Click "More info" → "Run anyway".',
    'У установщика нет платной цифровой подписи — так у большинства независимых open-source программ. Нажмите «Подробнее» → «Выполнить в любом случае».',
    'El instalador no tiene un certificado de firma de código de pago — eso es normal en la mayoría del software abierto independiente. Pulsa «Más información» → «Ejecutar de todas formas».',
    '安装程序没有付费的代码签名证书——这对大多数独立开源软件来说很正常。点击"更多信息"→"仍要运行"。',
  ],
  'help.faq4': ['Where are the files stored?', 'Где хранятся файлы?', '¿Dónde se guardan los archivos?', '文件存储在哪里？'],
  'help.faq4Text': [
    'The engine and models live in folders you can change on the "Settings" tab (by default inside the app folder). Models take from 14 GB to hundreds of GB — pick a disk with free space. A model can be removed with the "🗑 Delete file" button on the "Models" tab.',
    'Движок и модели — в папках, которые можно изменить на вкладке «Настройки» (по умолчанию внутри папки приложения). Модели занимают от 14 GB до сотен GB — выбирайте диск с запасом. Удалить модель можно кнопкой «🗑 Удалить файл» на вкладке «Модели».',
    'El motor y los modelos están en carpetas que puedes cambiar en la pestaña «Ajustes» (por defecto, dentro de la carpeta de la app). Los modelos ocupan desde 14 GB hasta cientos de GB — elige un disco con espacio libre. Puedes eliminar un modelo con el botón «🗑 Eliminar archivo» en la pestaña «Modelos».',
    '引擎和模型存放在文件夹中，可在"设置"标签页更改（默认在应用文件夹内）。模型从 14 GB 到数百 GB 不等——请选择空间充足的磁盘。可以在"模型"标签页用"🗑 删除文件"按钮删除模型。',
  ],
  'help.faqVision': ['Sending images and video to the model', 'Как отправлять модели картинки и видео', 'Enviar imágenes y vídeo al modelo', '如何向模型发送图像和视频'],
  'help.faqVisionText': [
    'When enabling a model on the "Models" tab, choose a <b>Vision</b> mode (dynamic, GPU 0 or cpu). Only vision-capable models accept image input. Video additionally needs the FFmpeg libraries — when vision is enabled, the app checks for them and downloads them automatically if missing (progress is shown on the "Server" tab, "FFmpeg (video)" card).',
    'При включении модели на вкладке «Модели» выберите режим <b>Vision</b> (dynamic, GPU 0 или cpu). Картинки принимают только модели с поддержкой vision. Для видео дополнительно нужны библиотеки FFmpeg — при включении vision приложение проверит их и скачает автоматически, если их нет (прогресс виден на вкладке «Сервер», карточка «FFmpeg (видео)»).',
    'Al activar un modelo en la pestaña «Modelos», elige un modo <b>Vision</b> (dynamic, GPU 0 o cpu). Solo los modelos con soporte de vision aceptan imágenes. El vídeo necesita además las bibliotecas FFmpeg — al activar vision, la app las comprueba y las descarga automáticamente si faltan (el progreso se muestra en la pestaña «Servidor», en la tarjeta «FFmpeg (vídeo)»).',
    '在"模型"标签页启用模型时，选择 <b>Vision</b> 模式（dynamic、GPU 0 或 cpu）。只有支持 vision 的模型才能接受图像。视频还需要 FFmpeg 库——启用 vision 时，应用会检查并在缺失时自动下载（进度显示在"服务器"标签页的"FFmpeg（视频）"卡片中）。',
  ],
  'help.faq5': ['Can other programs use this server?', 'Можно ли использовать другие программы с этим сервером?', '¿Pueden otros programas usar este servidor?', '其他程序可以使用这个服务器吗？'],
  'help.faq5Text': [
    'Yes. The server speaks the OpenAI API: any client (including the Basalt web console — the "🌐 Open web console" button on the "Server" tab) can connect to http://127.0.0.1:8080. If you turned on "Share on the local network" on the "Server" tab, other devices connect to http://<this-PC\'s LAN IP>:8080 instead.',
    'Да. Сервер говорит на языке OpenAI API: любой клиент (в том числе веб-консоль самого Basalt — кнопка «🌐 Открыть веб-консоль» на вкладке «Сервер») может подключаться к http://127.0.0.1:8080. Если на вкладке «Сервер» включено «Открывать в локальной сети», другие устройства подключаются по адресу http://IP-адрес-этого-ПК:8080.',
    'Sí. El servidor habla el API de OpenAI: cualquier cliente (incluida la consola web de Basalt — el botón «🌐 Abrir consola web» en la pestaña «Servidor») puede conectarse a http://127.0.0.1:8080. Si activaste «Compartir en la red local» en la pestaña «Servidor», otros dispositivos se conectan a http://IP-de-la-red-de-este-PC:8080 en su lugar.',
    '可以。服务器使用 OpenAI API：任何客户端（包括 Basalt Web 控制台——"服务器"标签页上的"🌐 打开 Web 控制台"按钮）都可以连接到 http://127.0.0.1:8080。如果在"服务器"标签页开启了"在局域网中共享"，其他设备将连接到 http://本机局域网IP:8080。',
  ],
  'help.privacy': ['Privacy', 'Приватность', 'Privacidad', '隐私'],
  'help.privacyText': [
    'All computation happens on your computer. Messages, files and chat history are never sent anywhere — the internet is only needed to download the engine and models.',
    'Все вычисления идут на вашем компьютере. Сообщения, файлы и история диалогов никуда не отправляются — интернет нужен только при скачивании движка и моделей.',
    'Toda la computación se realiza en tu equipo. Los mensajes, archivos y el historial del chat no se envían a ninguna parte — internet solo se necesita para descargar el motor y los modelos.',
    '所有计算都在你的电脑上进行。消息、文件和聊天历史绝不会发送到任何地方——只有在下载引擎和模型时才需要互联网。',
  ],

  // diagnostics (help page bug report)
  'help.diagTitle': ['Diagnostics', 'Диагностика', 'Diagnóstico', '诊断'],
  'help.diagDesc': [
    'Collects app, system, GPU, engine and server information — without chat contents or API keys — and copies it to the clipboard. Paste it into a bug report.',
    'Собирает сведения о приложении, системе, GPU, движке и сервере — без содержимого чатов и API-ключей — и копирует в буфер обмена. Вставьте это в баг-репорт.',
    'Reúne información de la app, el sistema, la GPU, el motor y el servidor — sin chats ni claves de API — y la copia al portapapeles. Pégala en un informe de error.',
    '收集应用、系统、GPU、引擎和服务器信息——不包含聊天内容和 API 密钥——并复制到剪贴板。请将其粘贴到错误报告中。',
  ],
  'help.diagCopy': ['Copy diagnostic report', 'Скопировать диагностический отчёт', 'Copiar el informe de diagnóstico', '复制诊断报告'],
  'help.diagCopied': ['Copied to clipboard', 'Скопировано в буфер обмена', 'Copiado al portapapeles', '已复制到剪贴板'],
  'help.diagFailed': ['Failed to copy the report', 'Не удалось скопировать отчёт', 'No se pudo copiar el informe', '复制报告失败'],

  // app updates
  'update.title': ['Update available', 'Доступно обновление', 'Actualización disponible', '有可用更新'],
  'update.desc': ['Version {0} is out — you have {1}.', 'Вышла версия {0} — у вас {1}.', 'Ya salió la versión {0} — tú tienes la {1}.', '{0} 版本已发布——你当前是 {1}。'],
  'update.button': ['⬇ Update', '⬇ Обновить', '⬇ Actualizar', '⬇ 更新'],
  'update.downloading': ['Downloading {0}%…', 'Скачиваю {0}%…', 'Descargando {0}%…', '正在下载 {0}%…'],
  'update.install': ['Install and restart', 'Установить и перезапустить', 'Instalar y reiniciar', '安装并重启'],
  'update.confirmInstall': [
    'The app will close and the installer window will open — just follow its steps. If Windows shows a security warning, click "More info" → "Run anyway". Your settings and conversations are kept.\n\nContinue?',
    'Приложение закроется и откроется окно установщика — просто следуй его шагам. Если Windows покажет предупреждение безопасности, нажми «Подробнее» → «Выполнить в любом случае». Настройки и диалоги сохранятся.\n\nПродолжить?',
    'La app se cerrará y se abrirá la ventana del instalador — solo sigue sus pasos. Si Windows muestra un aviso de seguridad, pulsa «Más información» → «Ejecutar de todas formas». Tu configuración y tus conversaciones se conservan.\n\n¿Continuar?',
    '应用将关闭并打开安装程序窗口——只需按它的步骤操作。如果 Windows 显示安全警告，请点击"更多信息"→"仍要运行"。你的设置和对话会保留。\n\n继续吗？',
  ],
  'update.later': ['Later', 'Позже', 'Más tarde', '稍后'],
  'update.failed': ['Update error: {0}', 'Ошибка обновления: {0}', 'Error de actualización: {0}', '更新错误：{0}'],
  'update.check': ['Check for updates', 'Проверить обновления', 'Comprobar actualizaciones', '检查更新'],
  'update.checking': ['Checking…', 'Проверяю…', 'Comprobando…', '正在检查…'],
  'update.upToDate': ['You are up to date (v{0}).', 'Обновления не нужны — у вас последняя версия (v{0}).', 'Estás al día (v{0}).', '已是最新版本（v{0}）。'],
  'update.newer': ['Version {0} is available!', 'Доступна версия {0}!', '¡La versión {0} está disponible!', '{0} 版本已可用！'],
  'update.checkFailed': ['Could not check for updates: {0}', 'Не удалось проверить обновления: {0}', 'No se pudieron comprobar las actualizaciones: {0}', '无法检查更新：{0}'],
  'update.flowHint': [
    'The app will close itself and the installer window will open — follow its steps to finish. Your settings and conversations are kept.',
    'Приложение само закроется и откроется окно установщика — просто следуй его шагам. Настройки и диалоги сохранятся.',
    'La app se cerrará sola y se abrirá la ventana del instalador — sigue sus pasos para terminar. Tu configuración y tus conversaciones se conservan.',
    '应用会自动关闭并打开安装程序窗口——按它的步骤操作即可完成。你的设置和对话会保留。',
  ],

  // engine update banner (a newer Basalt engine release exists)
  'engineUpdate.avail': ['Basalt engine v{0} is available — you have v{1}.', 'Доступен движок Basalt v{0} — у вас v{1}.', 'El motor Basalt v{0} está disponible — tú tienes la v{1}.', 'Basalt 引擎 v{0} 已发布——你当前是 v{1}。'],
  'engineUpdate.btn': ['⬇ Update engine', '⬇ Обновить движок', '⬇ Actualizar motor', '⬇ 更新引擎'],
  'engineUpdate.updating': ['Updating engine…', 'Обновляю движок…', 'Actualizando el motor…', '正在更新引擎…'],
  'engineUpdate.failed': ['Update failed: {0}', 'Не удалось обновить: {0}', 'No se pudo actualizar: {0}', '更新失败：{0}'],
  'engineUpdate.retry': ['Retry', 'Повторить', 'Reintentar', '重试'],
  'engineUpdate.cancel': ['Cancel', 'Отменить', 'Cancelar', '取消'],
  'engineUpdate.later': ['Later', 'Позже', 'Más tarde', '稍后'],

  // "what's new" modal (shown after the app itself was updated)
  'whatsnew.title': ["What's new", 'Что нового', 'Novedades', '更新内容'],
  'whatsnew.loading': ['Loading release notes…', 'Загружаю заметки к релизу…', 'Cargando las notas de la versión…', '正在加载更新说明…'],
  'whatsnew.gotIt': ['Got it', 'Понятно', 'Entendido', '知道了'],

  // chat: conversation list (search, pin, rename, export)
  'chat.searchConvs': ['Search conversations…', 'Поиск по диалогам…', 'Buscar conversaciones…', '搜索对话…'],
  'chat.noSearchResults': ['Nothing found', 'Ничего не найдено', 'No se encontró nada', '未找到结果'],
  'chat.pin': ['Pin conversation', 'Закрепить диалог', 'Fijar conversación', '置顶对话'],
  'chat.unpin': ['Unpin conversation', 'Открепить диалог', 'Desfijar conversación', '取消置顶'],
  'chat.rename': ['Rename', 'Переименовать', 'Renombrar', '重命名'],
  'chat.renamePrompt': ['New conversation title:', 'Новое название диалога:', 'Nuevo título de la conversación:', '新的对话标题：'],
  'chat.exportMd': ['Export as Markdown', 'Экспорт в Markdown', 'Exportar como Markdown', '导出为 Markdown'],
  'chat.exportJson': ['Export as JSON', 'Экспорт в JSON', 'Exportar como JSON', '导出为 JSON'],
  'chat.exportTitle': ['Export conversation', 'Экспорт диалога', 'Exportar conversación', '导出对话'],
  'chat.exported': ['Saved to {0}', 'Сохранено в {0}', 'Guardado en {0}', '已保存到 {0}'],
  'chat.exportImages': ['{0} image(s) attached', 'Прикреплено изображений: {0}', '{0} imagen(es) adjunta(s)', '已附加 {0} 张图像'],
  'chat.roleYou': ['You', 'Вы', 'Tú', '你'],
  'chat.roleModel': ['Model', 'Модель', 'Modelo', '模型'],

  // chat: message actions
  'chat.regenerate': ['Regenerate', 'Заново', 'Regenerar', '重新生成'],
  'chat.regenerateTitle': ['Send this question again', 'Отправить этот вопрос заново', 'Volver a enviar esta pregunta', '重新发送这个问题'],
  'chat.edit': ['Edit', 'Редактировать', 'Editar', '编辑'],
  'chat.editTitle': ['Edit and resend', 'Редактировать и отправить заново', 'Editar y reenviar', '编辑并重新发送'],
  'chat.copy': ['Copy', 'Копировать', 'Copiar', '复制'],
  'chat.copyTitle': ['Copy the message text', 'Копировать текст сообщения', 'Copiar el texto del mensaje', '复制消息文本'],
  'chat.copied': ['Copied!', 'Скопировано!', '¡Copiado!', '已复制！'],
  'chat.showOlder': ['Show {0} older messages', 'Показать ещё {0}', 'Mostrar {0} mensajes anteriores', '显示更早的 {0} 条消息'],
  'chat.saveEdit': ['Save & resend', 'Сохранить и отправить', 'Guardar y reenviar', '保存并重新发送'],
  'chat.cancelEdit': ['Cancel', 'Отмена', 'Cancelar', '取消'],

  // chat: system notification when a reply finishes out of view
  'chat.notifyTitle': ['Response ready', 'Ответ готов', 'Respuesta lista', '回复已就绪'],
  'chat.notifyBody': ['New reply in the conversation', 'Новый ответ в диалоге', 'Nueva respuesta en la conversación', '对话中有新回复'],

  // chat: system prompt
  'chat.promptBtn': ['Prompt', 'Промпт', 'Prompt', '提示词'],
  'chat.promptTitle': ['System prompt — sets the model behaviour in this conversation', 'Системный промпт — задаёт поведение модели в этом диалоге', 'Prompt de sistema — define el comportamiento del modelo en esta conversación', '系统提示词——设定模型在此对话中的行为'],
  'chat.promptPlaceholder': [
    'Describe the role or rules for the model… (applies to every message in this conversation)',
    'Опишите роль или правила для модели… (применяется к каждому сообщению в этом диалоге)',
    'Describe el rol o las reglas para el modelo… (se aplica a cada mensaje de esta conversación)',
    '描述模型的角色或规则…（适用于此对话中的每条消息）',
  ],
  'chat.presetNone': ['— none —', '— без промпта —', '— ninguno —', '— 无 —'],
  'chat.presetCustom': ['custom', 'свой', 'personalizado', '自定义'],
  'chat.presetCoderShort': ['Programmer', 'Программист', 'Programador', '程序员'],
  'chat.presetTranslatorShort': ['Translator', 'Переводчик', 'Traductor', '翻译'],
  'chat.presetEli5Short': ['Explain simply', 'Объясни просто', 'Explica simple', '通俗解释'],
  'chat.presetCoder': [
    'You are an experienced software engineer. Answer concisely and precisely; use fenced code blocks with the language tag; mention pitfalls and alternatives where relevant.',
    'Ты — опытный инженер-программист. Отвечай кратко и точно; используй блоки кода с указанием языка; упоминай подводные камни и альтернативы, если это уместно.',
    'Eres un ingeniero de software con experiencia. Responde de forma concisa y precisa; usa bloques de código con el idioma indicado; menciona los problemas comunes y las alternativas cuando sea relevante.',
    '你是一名经验丰富的软件工程师。回答要简洁准确；使用带语言标注的代码块；在相关时指出陷阱和替代方案。',
  ],
  'chat.presetTranslator': [
    'You are a professional translator. Translate faithfully, preserving tone, terminology and formatting. Offer alternatives when wording is ambiguous.',
    'Ты — профессиональный переводчик. Переводи точно, сохраняя тон, терминологию и форматирование. Предлагай варианты при двусмысленности.',
    'Eres un traductor profesional. Traduce con fidelidad, conservando el tono, la terminología y el formato. Ofrece alternativas cuando la redacción sea ambigua.',
    '你是一名专业翻译。请忠实翻译，保留语气、术语和格式。措辞有歧义时提供备选方案。',
  ],
  'chat.presetEli5': [
    'Explain like the reader is five years old: simple words, short sentences, vivid analogies. No jargon without explanation.',
    'Объясняй как пятилетнему: простые слова, короткие предложения, живые аналогии. Без жаргона без пояснений.',
    'Explica como si tu lector tuviera cinco años: palabras sencillas, frases cortas, analogías vívidas. Nada de jerga sin explicación.',
    '像给五岁孩子讲解一样：用简单的词、短句子、生动的类比。不要使用未加解释的术语。',
  ],

  // chat: saved prompt presets
  'chat.promptsBtnTitle': [
    'Saved prompts — activate one as the system prompt for every chat',
    'Сохранённые промпты — активировать как системный промпт для всех чатов',
    'Prompts guardados — activa uno como prompt de sistema para todos los chats',
    '已保存的提示词——激活后可作为所有聊天的系统提示词',
  ],
  'chat.promptsTitle': ['Saved prompts', 'Сохранённые промпты', 'Prompts guardados', '已保存的提示词'],
  'chat.promptsAdd': ['+ New', '+ Новый', '+ Nuevo', '+ 新建'],
  'chat.promptsClose': ['Close', 'Закрыть', 'Cerrar', '关闭'],
  'chat.promptsEmpty': [
    'No saved prompts yet. Add one — it will be one click away in every chat.',
    'Сохранённых промптов пока нет. Добавьте — он будет под рукой в каждом чате.',
    'Todavía no hay prompts guardados. Añade uno — estará a un clic en todos los chats.',
    '还没有保存的提示词。添加一个——之后在每个聊天中点一下就能用。',
  ],
  'chat.promptsActivate': [
    'Click to use as the system prompt (click again to deactivate)',
    'Нажмите, чтобы использовать как системный промпт (ещё раз — чтобы выключить)',
    'Haz clic para usarlo como prompt de sistema (vuelve a hacer clic para desactivarlo)',
    '点击即可用作系统提示词（再次点击可停用）',
  ],
  'chat.promptsOverride': [
    'The active saved prompt takes precedence over the per-conversation system prompt.',
    'Активный сохранённый промпт важнее системного промпта диалога.',
    'El prompt guardado activo tiene prioridad sobre el prompt de sistema de la conversación.',
    '已激活的保存提示词优先于单个对话的系统提示词。',
  ],
  'chat.promptsNamePh': ['Name (e.g. "Programmer")', 'Название (например, «Программист»)', 'Nombre (p. ej. «Programador»)', '名称（例如"程序员"）'],
  'chat.promptsTextPh': ['Prompt text…', 'Текст промпта…', 'Texto del prompt…', '提示词内容…'],
  'chat.promptsSave': ['Save', 'Сохранить', 'Guardar', '保存'],

  // chat: context meter
  'chat.ctxUsedExact': ['{0} / {1} tokens ({2}%)', '{0} / {1} токенов ({2}%)', '{0} / {1} tokens ({2}%)', '{0} / {1} tokens（{2}%）'],

  // chat: context compaction (long conversations)
  'chat.compactSystem': [
    'You compact long conversations. Rewrite the transcript below as one concise summary: keep every fact, decision, file name, number, code change and open question; drop greetings and filler. Write in the same language as the conversation. The summary replaces the folded messages — the next model turn will see ONLY this summary plus the recent messages.',
    'Ты сжимаешь длинные диалоги. Перепиши транскрипт ниже в одно краткое резюме: сохрани все факты, решения, имена файлов, числа, правки кода и открытые вопросы; убери приветствия и воду. Пиши на языке диалога. Резюме заменяет свёрнутые сообщения — следующий ход модели увидит только это резюме и свежие сообщения.',
    'Resumes conversaciones largas. Reescribe la transcripción siguiente como un resumen conciso: conserva cada hecho, decisión, nombre de archivo, número, cambio de código y pregunta abierta; elimina saludos y relleno. Escribe en el idioma de la conversación. El resumen sustituye a los mensajes plegados: el siguiente turno verá SOLO este resumen y los mensajes recientes.',
    '你要压缩长对话。把下面的转录改写为一段简洁摘要：保留所有事实、决定、文件名、数字、代码改动和未解决的问题；去掉寒暄和废话。用对话本身的语言写。摘要将替代被折叠的消息——下一轮模型只会看到这段摘要和最近的消息。',
  ],
  'chat.compactUser': [
    'Summarize this part of the conversation:\n\n{0}',
    'Сожми эту часть диалога:\n\n{0}',
    'Resume esta parte de la conversación:\n\n{0}',
    '压缩这段对话：\n\n{0}',
  ],
  'chat.compactPrev': [
    'Summary of the even earlier messages:',
    'Резюме ещё более ранней части:',
    'Resumen de las partes aún anteriores:',
    '更早内容的摘要：',
  ],
  'chat.compactDivider': [
    '— older messages compacted into a summary —',
    '— ранние сообщения свёрнуты в резюме —',
    '— mensajes antiguos compactados en un resumen —',
    '—— 较早的消息已压缩为摘要 ——',
  ],
  'chat.compacted': [
    'Compacted {0} older messages into a summary',
    '{0} старых сообщений свёрнуты в резюме',
    '{0} mensajes antiguos resumidos en un resumen',
    '已将 {0} 条旧消息压缩为摘要',
  ],
  'chat.compactFailed': [
    'Context nearly full — auto-compaction failed',
    'Контекст почти полон — автосжатие не удалось',
    'Contexto casi lleno — falló la compactación automática',
    '上下文快满了——自动压缩失败',
  ],
  'chat.summaryBlock': [
    'Summary of the earlier part of this conversation (older messages were compacted):\n{0}',
    'Резюме более ранней части этого диалога (старые сообщения свёрнуты):\n{0}',
    'Resumen de la parte anterior de esta conversación (los mensajes antiguos fueron compactados):\n{0}',
    '本次对话较早部分的摘要（旧消息已压缩）：\n{0}',
  ],
  'chat.compactHint': [
    'The model has a context limit. When it gets close, older messages are replaced by a summary so the conversation can continue. The full history stays here — scroll up or use "Show older" to read it.',
    'У модели есть лимит контекста. Когда приближается к нему, старые сообщения заменяются резюме, чтобы диалог мог продолжаться. Полная история остаётся здесь — прокрутите вверх или нажмите «Показать ещё».',
    'El modelo tiene un límite de contexto. Al acercarse, los mensajes antiguos se sustituyen por un resumen para que la conversación continúe. El historial completo queda aquí: desplázate hacia arriba o usa "Mostrar anteriores".',
    '模型有上下文限制。接近上限时，旧消息会被摘要替代，对话得以继续。完整历史仍在这里——向上滚动或点击“显示更早的消息”。',
  ],

  // setup wizard
  'setup.wstep1': ['System', 'Система', 'Sistema', '系统'],
  'setup.wstep2': ['Engine', 'Движок', 'Motor', '引擎'],
  'setup.wstep3': ['Readiness', 'Готовность', 'Preparación', '就绪状态'],
  'setup.wstep4': ['Model', 'Модель', 'Modelo', '模型'],
  'setup.back': ['← Back', '← Назад', '← Atrás', '← 返回'],
  'setup.nextStep': ['Next →', 'Далее →', 'Siguiente →', '下一步 →'],
  'setup.foldersTitle': ['Folders', 'Папки', 'Carpetas', '文件夹'],
  'setup.foldersDesc': [
    'Where the engine and models are stored. Models are huge — pick a disk with plenty of free space.',
    'Где хранятся движок и модели. Модели огромные — выбирайте диск с большим запасом места.',
    'Dónde se guardan el motor y los modelos. Los modelos son enormes — elige un disco con mucho espacio libre.',
    '引擎和模型的存储位置。模型非常大——请选择空间充足的磁盘。',
  ],
  'setup.change': ['Change…', 'Изменить…', 'Cambiar…', '更改…'],
  'setup.engineUpdateAvail': [
    'Engine update available: v{0} (you have v{1}).',
    'Доступно обновление движка: v{0} (у вас v{1}).',
    'Actualización del motor disponible: v{0} (tú tienes la v{1}).',
    '有可用的引擎更新：v{0}（你当前是 v{1}）。',
  ],
  'setup.engineUpdateBtn': ['⬇ Update engine', '⬇ Обновить движок', '⬇ Actualizar motor', '⬇ 更新引擎'],
  'setup.stepReadyDesc': [
    'Run the readiness check — it verifies the GPU, driver (R580+), cuBLAS 13, the Python environment and FFmpeg.',
    'Запустите проверку готовности — она проверит GPU, драйвер (R580+), cuBLAS 13, Python-окружение и FFmpeg.',
    'Ejecuta la comprobación de preparación — verificará la GPU, el controlador (R580+), cuBLAS 13, el entorno Python y FFmpeg.',
    '运行就绪检查——它会检查 GPU、驱动（R580+）、cuBLAS 13、Python 环境和 FFmpeg。',
  ],
  'setup.stepModelDesc': [
    'The engine is installed. Now download a model and start the server.',
    'Движок установлен. Теперь скачайте модель и запустите сервер.',
    'El motor está instalado. Ahora descarga un modelo e inicia el servidor.',
    '引擎已安装。现在下载一个模型并启动服务器。',
  ],
  'setup.goModelsBtn': ['📦 Go to models', '📦 К моделям', '📦 Ir a modelos', '📦 前往模型'],

  // server error diagnostics
  'server.errPortBusy': ['The port is busy', 'Порт занят', 'El puerto está ocupado', '端口被占用'],
  'server.errPortBusyDesc': [
    'Another program is using port {0}. Change the port in settings, then start the server again.',
    'Другая программа использует порт {0}. Измените порт в настройках и запустите сервер снова.',
    'Otro programa está usando el puerto {0}. Cambia el puerto en los ajustes e inicia el servidor de nuevo.',
    '另一个程序正在使用端口 {0}。请在设置中更改端口，然后再次启动服务器。',
  ],
  'server.errGpu': ['GPU or driver problem', 'Проблема с GPU или драйвером', 'Problema de GPU o controlador', 'GPU 或驱动问题'],
  'server.errGpuDesc': [
    'Basalt needs an NVIDIA Blackwell GPU (RTX 50 series) and driver R580+. Run the readiness check and update the driver if needed.',
    'Basalt требует GPU NVIDIA Blackwell (RTX 50-й серии) и драйвер R580+. Запустите проверку готовности и обновите драйвер, если нужно.',
    'Basalt necesita una GPU NVIDIA Blackwell (series RTX 50) y controlador R580+. Ejecuta la comprobación de preparación y actualiza el controlador si es necesario.',
    'Basalt 需要 NVIDIA Blackwell GPU（RTX 50 系列）和 R580+ 驱动。运行就绪检查，如有需要请更新驱动。',
  ],
  'server.errModel': ['Model problem', 'Проблема с моделью', 'Problema con el modelo', '模型问题'],
  'server.errModelDesc': [
    'The configured model file is missing or unreadable. Check it on the "Models" tab.',
    'Файл настроенной модели отсутствует или не читается. Проверьте его на вкладке «Модели».',
    'Falta el archivo de modelo configurado o no se puede leer. Compruébalo en la pestaña «Modelos».',
    '配置的模型文件缺失或无法读取。请在"模型"标签页中检查。',
  ],
  'server.errGeneric': ['The engine exited with an error', 'Движок завершился с ошибкой', 'El motor terminó con un error', '引擎退出时发生错误'],
  'server.errGenericDesc': [
    'Look at the log below for details, or copy the error and ask for help.',
    'Посмотрите журнал ниже или скопируйте ошибку и обратитесь за помощью.',
    'Mira el registro abajo para ver los detalles, o copia el error y pide ayuda.',
    '请查看下面的日志了解详情，或复制错误并求助。',
  ],
  'server.goSettings': ['Open settings', 'Открыть настройки', 'Abrir ajustes', '打开设置'],
  'server.goModels': ['Open models', 'Открыть модели', 'Abrir modelos', '打开模型'],
  'server.goSetup': ['Run readiness check', 'Проверить готовность', 'Comprobar preparación', '检查就绪状态'],
  'server.nvidiaDrivers': ['NVIDIA drivers ↗', 'Драйверы NVIDIA ↗', 'Controladores NVIDIA ↗', 'NVIDIA 驱动程序 ↗'],
  'server.copyError': ['Copy error', 'Скопировать ошибку', 'Copiar error', '复制错误'],
  'server.startFailed': ['Could not start: {0}', 'Не удалось запустить: {0}', 'No se pudo iniciar: {0}', '无法启动：{0}'],
  'server.saveLog': ['💾 Save the log', '💾 Сохранить журнал', '💾 Guardar el registro', '💾 保存日志'],

  // sidebar live metrics
  'metrics.hint': [
    'Live engine metrics (sampled every few seconds): decode speed, GPU memory, utilization and temperature.',
    'Живые метрики движка (обновляются каждые несколько секунд): скорость декода, память GPU, загрузка и температура.',
    'Métricas en vivo del motor (se muestrean cada pocos segundos): velocidad de decodificación, memoria de GPU, uso y temperatura.',
    '引擎实时指标（每几秒采样一次）：解码速度、GPU 内存、利用率和温度。',
  ],
  'metrics.speed': ['speed', 'скорость', 'velocidad', '速度'],

  // settings: behaviour
  'settings.behaviour': ['App behaviour', 'Поведение приложения', 'Comportamiento de la app', '应用行为'],
  'settings.autostartServer': [
    'Start the server when the app opens',
    'Запускать сервер при открытии приложения',
    'Iniciar el servidor al abrir la app',
    '打开应用时启动服务器',
  ],
  'settings.minimizeTray': [
    'Minimize to the tray when the window is closed',
    'Сворачивать в трей при закрытии окна',
    'Minimizar a la bandeja al cerrar la ventana',
    '关闭窗口时最小化到系统托盘',
  ],
  'settings.autostartApp': [
    'Start the app at system startup',
    'Запускать приложение при старте системы',
    'Iniciar la app al iniciar el sistema',
    '开机时启动应用',
  ],
  'settings.trayHint': [
    'The app keeps running in the background — the server stays up. Left-click the tray icon to show the window.',
    'Приложение продолжает работать в фоне — сервер остаётся запущен. Клик по иконке в трее покажет окно.',
    'La app sigue en segundo plano — el servidor continúa activo. Haz clic izquierdo en el icono de la bandeja para mostrar la ventana.',
    '应用会在后台继续运行——服务器保持启动。左键点击托盘图标即可显示窗口。',
  ],
  'server.tuneBtn': ['🎛 Tune my setup', '🎛 Настроить под себя', '🎛 Ajustar a mi equipo', '🎛 按我的硬件调优'],
  'tuning.title': ['Tuning wizard', 'Мастер настройки', 'Asistente de ajuste', '调优向导'],
  'tuning.sub': [
    'Answer two questions — the wizard suggests KV cache, context size, vision mode and parallelism for your activated models, based on your actual VRAM and RAM.',
    'Ответьте на два вопроса — мастер предложит KV-кэш, размер контекста, режим vision и параллельность для ваших включённых моделей, исходя из реальных VRAM и RAM.',
    'Responde dos preguntas — el asistente sugiere caché KV, tamaño de contexto, modo de visión y paralelismo para tus modelos activados, según tu VRAM y RAM reales.',
    '回答两个问题——向导会根据你真实的显存和内存，为已启用的模型建议 KV 缓存、上下文大小、视觉模式和并行度。',
  ],
  'tuning.hardware': ['Your machine: {0} VRAM · {1} RAM', 'Ваша машина: {0} VRAM · {1} RAM', 'Tu equipo: {0} de VRAM · {1} de RAM', '你的机器：{0} 显存 · {1} 内存'],
  'tuning.detecting': ['Detecting hardware…', 'Определяю железо…', 'Detectando hardware…', '正在检测硬件…'],
  'tuning.useCaseLabel': ['What will you use it for?', 'Для чего будете использовать?', '¿Para qué lo usarás?', '你打算用它做什么？'],
  'tuning.useCase.chat': ['💬 Chat & documents', '💬 Чат и документы', '💬 Chat y documentos', '💬 聊天与文档'],
  'tuning.useCase.coding': ['👨‍💻 Coding & agents', '👨‍💻 Код и агенты', '👨‍💻 Código y agentes', '👨‍💻 编程与智能体'],
  'tuning.useCase.vision': ['👁 Vision & video', '👁 Зрение и видео', '👁 Visión y vídeo', '👁 视觉与视频'],
  'tuning.useCase.batch': ['⚡ Batch / parallel', '⚡ Пакетная / параллельная', '⚡ Lotes / paralelo', '⚡ 批量 / 并行'],
  'tuning.priorityLabel': ['Priority', 'Приоритет', 'Prioridad', '优先级'],
  'tuning.priority.speed': ['🚀 Speed', '🚀 Скорость', '🚀 Velocidad', '🚀 速度'],
  'tuning.priority.balance': ['⚖️ Balance', '⚖️ Баланс', '⚖️ Equilibrio', '⚖️ 平衡'],
  'tuning.priority.quality': ['🎯 Quality', '🎯 Качество', '🎯 Calidad', '🎯 质量'],
  'tuning.maxRunning': ['Parallel requests: {0} → {1}', 'Параллельных запросов: {0} → {1}', 'Peticiones en paralelo: {0} → {1}', '并行请求数：{0} → {1}'],
  'tuning.computing': ['Computing…', 'Считаю…', 'Calculando…', '计算中…'],
  'tuning.warn.vramTight': ['Pack ({0} GiB) does not fit in VRAM', 'Упаковка ({0} GiB) не влезает в VRAM', 'El paquete ({0} GiB) no cabe en la VRAM', '模型包（{0} GiB）装不进显存'],
  'tuning.warn.ramSpill': ['MoE pack ({0} GiB) spills into RAM — works, slower', 'MoE-упаковка ({0} GiB) уходит в RAM — работает, но медленнее', 'El paquete MoE ({0} GiB) se derrama a RAM — funciona, más lento', 'MoE 模型包（{0} GiB）溢出到内存——可用，但更慢'],
  'tuning.warn.packTooBig': ['Pack ({0} GiB) does not fit in VRAM + RAM', 'Упаковка ({0} GiB) не влезает в VRAM + RAM', 'El paquete ({0} GiB) no cabe en VRAM + RAM', '模型包（{0} GiB）装不进显存 + 内存'],
  'tuning.warn.contextCapped': ['Context reduced {0} → {1}: the KV budget will not hold {0}', 'Контекст урезан {0} → {1}: KV-бюджет не удержит {0}', 'Contexto reducido {0} → {1}: el presupuesto KV no sostendrá {0}', '上下文从 {0} 降至 {1}：KV 预算无法支撑 {0}'],
  'tuning.restartNote': [
    'Applying restarts the server if it is running — the settings are read at startup.',
    'Применение перезапустит сервер, если он запущен — настройки читаются при старте.',
    'Aplicar reiniciará el servidor si está en ejecución: los ajustes se leen al iniciar.',
    '应用后将重启服务器（如果在运行）——设置在启动时读取。',
  ],
  'tuning.apply': ['Apply', 'Применить', 'Aplicar', '应用'],
  'tuning.applying': ['Applying…', 'Применяю…', 'Aplicando…', '正在应用…'],
  'tuning.noModels': [
    'No activated models — enable one on the "Models" tab first.',
    'Нет включённых моделей — сначала включите одну на вкладке «Модели».',
    'No hay modelos activados: activa uno en la pestaña «Modelos» primero.',
    '没有已启用的模型——请先在“模型”标签页启用一个。',
  ],
  // chat: per-conversation export (file-content labels) + honest context usage
  'chat.exportedOn': ['Exported on {0}', 'Экспортировано {0}', 'Exportado el {0}', '导出时间：{0}'],
  'chat.exportSysPrompt': ['System prompt', 'Системный промпт', 'Prompt de sistema', '系统提示词'],
  'chat.ctxUsageHint': [
    'The engine\'s own prompt-token count for the last request in this conversation — the context that was actually sent to the model. Appears once the engine reports real usage; nothing is ever estimated.',
    'Токены промпта последнего запроса в этом диалоге — их насчитал сам движок: столько контекста ушло модели. Показывается, только когда движок сообщил точное число; ничего не оценивается.',
    'Tokens del prompt de la última petición de esta conversación — los cuenta el propio motor: tanto contexto se envió realmente al modelo. Aparece cuando el motor informa del uso real; nunca se estima nada.',
    '本次对话最近一次请求的提示词 token 数——由引擎统计，即实际发送给模型的上下文量。仅在引擎报告真实用量后显示，绝不估算。',
  ],
  // models: best-for-your-machine badge + scenario presets
  'models.bestForMachine': ['★ best for your machine', '★ лучше всего для вашей машины', '★ lo mejor para tu equipo', '★ 最适合你的机器'],
  'presets.title': ['Scenario presets', 'Готовые сценарии', 'Presets por escenario', '场景预设'],
  'presets.sub': [
    'Pick a scenario — the app chooses the right model and pack for your machine, downloads it and enables it in the server.',
    'Выберите сценарий — приложение само подберёт модель и упаковку под вашу машину, скачает их и включит в сервер.',
    'Elige un escenario: la app elige el modelo y el paquete adecuados a tu equipo, los descarga y los activa en el servidor.',
    '选择一个场景——应用会自动挑选适合你机器的模型和模型包，下载并在服务器中启用。',
  ],
  'presets.coding.name': ['💻 Coding agent', '💻 Код и агенты', '💻 Agente de código', '💻 编程智能体'],
  'presets.coding.desc': [
    'Reasoning-heavy work: coding agents, refactors and code review.',
    'Работа с рассуждениями: кодинг-агенты, рефакторинг и ревью кода.',
    'Trabajo intensivo en razonamiento: agentes de código, refactorizaciones y revisión de código.',
    '重度推理任务：编程智能体、代码重构与代码审查。',
  ],
  'presets.vision.name': ['👁 Vision & video', '👁 Зрение и видео', '👁 Visión y vídeo', '👁 视觉与视频'],
  'presets.vision.desc': [
    'Image and video understanding on the flagship MoE — pictures, clips and long context.',
    'Понимание картинок и видео на флагманской MoE — изображения, ролики и длинный контекст.',
    'Comprensión de imágenes y vídeo en el modelo insignia MoE: fotos, clips y contexto largo.',
    '旗舰 MoE 模型的图像与视频理解——图片、视频片段与长上下文。',
  ],
  'presets.chat.name': ['💬 Fast chat', '💬 Быстрый чат', '💬 Chat rápido', '💬 快速聊天'],
  'presets.chat.desc': [
    'Quick interactive chat: the lightweight, fast and efficient model.',
    'Быстрый диалог: лёгкая, быстрая и экономичная модель.',
    'Chat rápido e interactivo: el modelo ligero, rápido y económico.',
    '快速交互式聊天：轻量、快速且高效的模型。',
  ],
  'presets.roleplay.name': ['🎭 Roleplay', '🎭 Ролевые игры', '🎭 Interpretación', '🎭 角色扮演'],
  'presets.roleplay.desc': [
    'Character chat and storytelling in many languages, with long context.',
    'Ролевые диалоги и сторителлинг на многих языках, с длинным контекстом.',
    'Chat de personajes y narrativa en muchos idiomas, con contexto largo.',
    '多语言角色扮演与故事对话，支持长上下文。',
  ],
  'presets.ready': ['Ready', 'Готово', 'Listo', '就绪'],
  'presets.activate': ['▶ Activate', '▶ Включить', '▶ Activar', '▶ 启用'],
  'presets.download': ['⬇ Download', '⬇ Скачать', '⬇ Descargar', '⬇ 下载'],
  'presets.downloading': ['Downloading…', 'Скачивается…', 'Descargando…', '下载中…'],
  'presets.modelMissing': [
    'This model is not in the current catalog — Basalt may have renamed or removed it.',
    'Этой модели нет в текущем каталоге — Basalt мог переименовать её или удалить.',
    'Este modelo no está en el catálogo actual: Basalt pudo renombrarlo o quitarlo.',
    '当前目录中没有这个模型——Basalt 可能已重命名或移除它。',
  ],
  'presets.noPacks': [
    'This model has no downloadable packs yet.',
    'У этой модели пока нет загружаемых упаковок.',
    'Este modelo todavía no tiene paquetes descargables.',
    '这个模型暂无可下载的模型包。',
  ],
  'chat.promptsDelete': ['Delete prompt', 'Удалить промпт', 'Eliminar prompt', '删除提示词'],
  'chat.busyWait': ['Wait for the current reply to finish', 'Дождитесь окончания ответа', 'Espera a que termine la respuesta actual', '请等待当前回复完成'],
  'integrations.apiKey': ['API Key', 'API-ключ', 'Clave API', 'API 密钥'],
  'integrations.baseUrl': ['Base URL', 'Base URL', 'URL base', 'Base URL'],
  'integrations.modelId': ['Model ID', 'ID модели', 'ID del modelo', '模型 ID'],
  'integrations.model': ['Model', 'Модель', 'Modelo', '模型'],
  // benchmark leaderboard (Server tab)
  'leaderboard.shareToggle': [
    'Share scores to the leaderboard — anonymous, no personal data',
    'Делиться результатами в лидерборд — анонимно, без личных данных',
    'Compartir puntuaciones en la clasificación — anónimo, sin datos personales',
    '分享成绩到排行榜——匿名，不含个人数据',
  ],
  'leaderboard.shareNote': [
    'Posts a public GitHub issue with the model name, GPU, speed numbers, app version and date — never usernames, file paths, IPs or hostnames.',
    'Публикует публичный issue на GitHub: название модели, видеокарту, числа скорости, версию приложения и дату — никогда имена пользователей, пути, IP или имена компьютеров.',
    'Publica un issue público de GitHub con el nombre del modelo, la GPU, las cifras de velocidad, la versión de la app y la fecha — nunca nombres de usuario, rutas, IP ni nombres de equipo.',
    '发布公开的 GitHub issue，仅包含模型名称、GPU、速度数据、应用版本和日期——绝不包含用户名、文件路径、IP 或主机名。',
  ],
  'leaderboard.shareBtn': ['🏆 Share to leaderboard', '🏆 Отправить в лидерборд', '🏆 Compartir en la clasificación', '🏆 分享到排行榜'],
  'leaderboard.viewBtn': ['📊 Leaderboard', '📊 Лидерборд', '📊 Clasificación', '📊 排行榜'],
  'leaderboard.loading': ['Loading…', 'Загрузка…', 'Cargando…', '加载中…'],
  'leaderboard.empty': [
    'No scores yet — run a benchmark and share the first one!',
    'Пока нет результатов — запустите тест и поделитесь первым!',
    'Aún no hay puntuaciones: ¡ejecuta una prueba y comparte la primera!',
    '还没有成绩——运行基准测试，分享第一个成绩吧！',
  ],
  'leaderboard.errorMissing': [
    'The leaderboard repository is not available yet — please check back later.',
    'Репозиторий лидерборда пока недоступен — загляните позже.',
    'El repositorio de la clasificación aún no está disponible: vuelve a intentarlo más tarde.',
    '排行榜仓库尚未开放——请稍后再试。',
  ],
  'leaderboard.errorNetwork': [
    'Could not reach GitHub — check your connection.',
    'Не удалось связаться с GitHub — проверьте подключение.',
    'No se pudo contactar con GitHub: comprueba tu conexión.',
    '无法连接 GitHub——请检查网络连接。',
  ],
  'leaderboard.colModel': ['Model', 'Модель', 'Modelo', '模型'],
  'leaderboard.colGpu': ['GPU', 'GPU', 'GPU', 'GPU'],
  'leaderboard.colEngine': ['Engine', 'Движок', 'Motor', '引擎'],
  'leaderboard.colTtft': ['first token, ms', 'первый токен, мс', 'primer token, ms', '首 token，ms'],
  'leaderboard.colDate': ['Date', 'Дата', 'Fecha', '日期'],
  // ===== light theme toggle (Settings appearance card) =====
  'settings.theme': ['Appearance', 'Оформление', 'Apariencia', '外观'],
  'settings.themeDark': ['🌙 Dark', '🌙 Тёмная', '🌙 Oscuro', '🌙 深色'],
  'settings.themeLight': ['☀️ Light', '☀️ Светлая', '☀️ Claro', '☀️ 浅色'],
  'settings.themeHint': [
    'Applies instantly across the whole app and is remembered on this device.',
    'Применяется сразу во всём приложении и запоминается на этом устройстве.',
    'Se aplica al instante en toda la app y se recuerda en este dispositivo.',
    '立即应用于整个应用，并记住此设备上的选择。',
  ],

  // per-conversation token usage statistics (sidebar rows + chat topbar badge)
  'chat.tokensHint': [
    'Tokens: {0} total ({1} in / {2} out)',
    'Токенов: {0} всего ({1} вх. / {2} исх.)',
    'Tokens: {0} en total ({1} de entrada / {2} de salida)',
    'Token 数：共 {0}（输入 {1} / 输出 {2}）',
  ],
  'chat.tokShort': ['tok', 'ток', 'tok', 'tok'],

  // model pack update checking (re-download offers on the Models page)
  'models.updateAvailable': ['update available', 'есть обновление', 'actualización disponible', '有更新'],
  'models.updateHint': [
    'The repository author updated this file — re-download it to get the new version.',
    'Автор репозитория обновил этот файл — скачайте его заново, чтобы получить новую версию.',
    'El autor del repositorio actualizó este archivo: vuelve a descargarlo para obtener la nueva versión.',
    '仓库作者更新了此文件——重新下载即可获取新版本。',
  ],
  'models.redownload': ['⬇ Re-download', '⬇ Скачать заново', '⬇ Volver a descargar', '⬇ 重新下载'],
  'models.redownloadConfirm': [
    'The Hugging Face repository has a newer version of {0}. The old file will be deleted and the new one downloaded — continue?',
    'В репозитории Hugging Face вышла новая версия файла {0}. Старый файл будет удалён, а новый скачан. Продолжить?',
    'El repositorio de Hugging Face tiene una versión más nueva de {0}. Se eliminará el archivo antiguo y se descargará el nuevo. ¿Continuar?',
    'Hugging Face 仓库中 {0} 有更新的版本。旧文件将被删除，然后下载新文件——是否继续？',
  ],

  // LAN web chat (LanCard): the hub-served phone-friendly chat page on the LAN
  'server.webchatTitle': ['Web chat', 'Веб-чат', 'Chat web', '网页聊天'],
  'server.webchatRunning': ['running', 'работает', 'en ejecución', '运行中'],
  'server.webchatStopped': ['stopped', 'остановлен', 'detenido', '已停止'],
  'server.webchatUrlsHint': [
    'Open on any phone, tablet or laptop in this network:',
    'Откройте на любом телефоне, планшете или ноутбуке в этой сети:',
    'Abre en cualquier móvil, tablet o portátil de esta red:',
    '在此网络中的任意手机、平板或笔记本电脑上打开：',
  ],
  'server.webchatStoppedHint': [
    'The chat page is not running right now — its port may be busy.',
    'Страница чата сейчас не работает — возможно, занят порт.',
    'La página de chat no se está ejecutando — es posible que el puerto esté ocupado.',
    '聊天页面当前未运行——端口可能被占用。',
  ],

  // "set it up for me" quick setup (Models page card): one-button model +
  // params pick for non-technical users
  'quickpick.title': ['Set it up for me', 'Настроить за меня', 'Configúralo por mí', '帮我配置'],
  'quickpick.sub': [
    'Answer two questions — the app picks the best model and settings for your machine, download included.',
    'Ответьте на два вопроса — приложение само подберёт лучшую модель и параметры под вашу машину, включая скачивание.',
    'Responde dos preguntas: la app elegirá el mejor modelo y los ajustes para tu máquina, descarga incluida.',
    '回答两个问题——应用会为你的机器挑选最佳模型和参数，包括下载。',
  ],
  'quickpick.run': ['Pick for me', 'Подобрать за меня', 'Elegir por mí', '帮我挑选'],
  'quickpick.noGpu': [
    'GPU memory could not be read — the pick needs it.',
    'Не удалось прочитать память GPU — для подбора она нужна.',
    'No se pudo leer la memoria de la GPU: la selección la necesita.',
    '无法读取 GPU 显存——挑选需要它。',
  ],
  'quickpick.noPick': [
    'No pack fits this machine for that combination — try another use case or priority.',
    'Для такой комбинации ни один пакет не подходит — попробуй другой сценарий или приоритет.',
    'Ningún paquete encaja para esa combinación — prueba otro caso de uso o prioridad.',
    '这种组合没有适配的模型包——试试其他用例或优先级。',
  ],
  'quickpick.tierFits': ['Fits your GPU', 'Вмещается в GPU', 'Cabe en tu GPU', '适配显卡'],
  'quickpick.tierPart': ['Partly in RAM', 'Частично в RAM', 'Parcialmente en RAM', '部分占用内存'],
  'quickpick.tierSsd': ['Spills to SSD (slow)', 'Выход на SSD (медленно)', 'Desborda a SSD (lento)', '溢出到 SSD（较慢）'],
  'quickpick.apply': ['Download & enable', 'Скачать и включить', 'Descargar y activar', '下载并启用'],
  'quickpick.activate': ['Enable', 'Включить', 'Activar', '启用'],
  'quickpick.ready': ['Set up', 'Настроено', 'Configurado', '已配置'],
  'quickpick.downloading': ['Downloading the pick…', 'Скачиваю подобранную модель…', 'Descargando la selección…', '正在下载所选模型…'],

  // "chat with your documents" (RAG phase 1): docs panel in the chat topbar +
  // the system-prompt instruction wrapping the keyword-search hits
  'chat.docsBtn': ['Docs', 'Документы', 'Documentos', '文档'],
  'chat.docsTitle': ['Chat with your documents', 'Общение с документами', 'Habla con tus documentos', '与文档对话'],
  'chat.docsPanel': ['Your documents', 'Ваши документы', 'Tus documentos', '你的文档'],
  'chat.docsHint': [
    'Pick a folder of .txt, .md or .pdf files — the app indexes it on this device, and answers can cite it.',
    'Выберите папку с .txt, .md или .pdf — приложение проиндексирует её на этом устройстве, и ответы смогут ссылаться на документы.',
    'Elige una carpeta con archivos .txt, .md o .pdf: la app la indexará en este dispositivo y las respuestas podrán citarla.',
    '选择包含 .txt、.md 或 .pdf 文件的文件夹——应用会在本设备上索引，回答可引用其中内容。',
  ],
  'chat.docsPick': ['Choose folder', 'Выбрать папку', 'Elegir carpeta', '选择文件夹'],
  'chat.docsIndexing': ['Indexing…', 'Индексирую…', 'Indexando…', '索引中…'],
  'chat.docsIndexed': ['{0} files · {1} passages', '{0} файлов · {1} фрагментов', '{0} archivos · {1} pasajes', '{0} 个文件 · {1} 个片段'],
  'chat.docsSearchToggle': [
    'Search the documents in every message',
    'Искать в документах в каждом сообщении',
    'Buscar en los documentos en cada mensaje',
    '每条消息都搜索文档',
  ],
  'chat.docsReindex': ['Re-index', 'Переиндексировать', 'Reindexar', '重新索引'],
  'chat.docsClear': ['Remove index', 'Убрать индекс', 'Quitar índice', '移除索引'],
  'chat.docsEmpty': [
    'No readable documents found (.txt, .md, .pdf).',
    'Не найдено читаемых документов (.txt, .md, .pdf).',
    'No se encontraron documentos legibles (.txt, .md, .pdf).',
    '未找到可读文档（.txt、.md、.pdf）。',
  ],
  'chat.docsErr': [
    'Could not index the folder.',
    'Не удалось проиндексировать папку.',
    'No se pudo indexar la carpeta.',
    '无法索引该文件夹。',
  ],
  'chat.docsLimit': [
    'The folder holds more files — indexed the first {0}.',
    'В папке больше файлов — проиндексированы первые {0}.',
    'La carpeta tiene más archivos: se indexaron los primeros {0}.',
    '文件夹中文件更多——已索引前 {0} 个。',
  ],
  'chat.ragInstruction': [
    'Use the document excerpts below to answer. When a fact comes from them, cite the source file in square brackets, e.g. [notes.md]. If the excerpts do not contain the answer, say so.',
    'Используй приведённые ниже фрагменты документов для ответа. Если факт взят из них — укажи файл в квадратных скобках, например [notes.md]. Если ответа в фрагментах нет — так и скажи.',
    'Usa los extractos de documentos siguientes para responder. Si un hecho procede de ellos, cita el archivo entre corchetes, p. ej. [notes.md]. Si los extractos no contienen la respuesta, dilo.',
    '使用下面的文档片段回答。如果事实来自其中，请用方括号引用来源文件，例如 [notes.md]。如果片段中没有答案，请直接说明。',
  ],
};

const LANG_IDX: Record<Lang, number> = { en: 0, ru: 1, es: 2, zh: 3 };

/** Narrow an unknown value to a supported Lang ('en' fallback). */
export function asLang(v: unknown): Lang {
  return LANGS.includes(v as Lang) ? (v as Lang) : 'en';
}

interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Sync from stored settings; unknown values fall back to 'en'. */
  syncLang: (l: string) => void;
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
  const syncLang = useCallback((l: string) => {
    setLangState(asLang(l));
  }, []);

  const t = useCallback(
    (key: string, ...args: (string | number)[]): string => {
      const entry = D[key];
      if (!entry) return key;
      let s = entry[LANG_IDX[lang]];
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