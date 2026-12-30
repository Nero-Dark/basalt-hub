import type { Lang } from './i18n';

/**
 * Bundled, localized "what's new" notes shown in the update modal.
 *
 * RELEASE PROCESS: add an entry for every version bump — all four languages.
 * The modal shows the entry matching the running app version in the user's
 * language, instantly and offline. Versions without an entry here fall back
 * to the latest GitHub release notes (English), the way it worked before.
 */
export interface ChangelogEntry {
  /** exact app version this entry belongs to, e.g. '0.8.1' */
  version: string;
  /** release notes as markdown, one per language */
  notes: Record<Lang, string>;
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.3.4',
    notes: {
      en: `### 🐛 The chat survives tab switches

Switching to another tab used to tear the chat page down: the request you just sent and the reply that was streaming in both vanished from the view, while the engine kept generating in the background. The chat now stays alive while hidden. Come back and everything is still there, and a reply that finishes on another tab is saved to the conversation as usual.

Also new: a system notification arrives when a reply finishes while you have left the chat tab, minimized the window or switched to another application. It carries the start of the answer; clicking it restores the window and jumps back to the chat. A reply you stopped with the Stop button stays silent.`,
      ru: `### 🐛 Чат переживает переключение вкладок

Раньше любое переключение вкладок разрушало чат: отправленный запрос и только что начавший ответ исчезали с экрана, хотя движок продолжал генерацию в фоне. Теперь чат остаётся живым, пока скрыт: после возвращения всё на месте, а ответ, закончившийся на другой вкладке, сохраняется в диалог как обычно.

Ещё одно новшество: по окончании генерации придёт системное уведомление, если ты ушёл с вкладки чата, свернул окно или переключился в другое приложение. В уведомлении будет начало ответа; щелчок по нему разворачивает окно и возвращает в чат. Вручную остановленный ответ молчит.`,
      es: `### 🐛 El chat sobrevive a los cambios de pestaña

Cambiar de pestaña desmontaba la página del chat: la petición que acababas de enviar y la respuesta que se estaba generando desaparecían de la vista, mientras el motor seguía trabajando en segundo plano. Ahora el chat permanece vivo aunque esté oculto: al volver, todo sigue en su sitio, y una respuesta que termine en otra pestaña se guarda en la conversación con normalidad.

Además: llega una notificación del sistema cuando una respuesta termina mientras has dejado la pestaña del chat, minimizado la ventana o cambiado a otra aplicación. Lleva el inicio de la respuesta; al hacer clic se restaura la ventana y vuelve al chat. Una respuesta detenida con el botón de detener se queda en silencio.`,
      zh: `### 🐛 切换标签页后聊天不再丢失

以前切换标签页会把聊天页面整个卸载：刚发出的请求和正在生成的回复都会从视图中消失，而引擎仍在后台继续生成。现在聊天页面在隐藏期间保持存活：切换回来时一切都还在，在其他标签页期间完成的回复也会照常保存到对话中。

另外：当回复完成时，如果你已离开聊天标签页、最小化了窗口或切换到了其他应用，会弹出系统通知，内容包含回复的开头。点击通知会恢复窗口并回到聊天。手动停止的回复不会弹出通知。`,
    },
  },
  {
    version: '1.3.3',
    notes: {
      en: `### 🧩 KV cache: only what your model supports

The KV selector in the enable dialog now lists just the cache formats your model's architecture accepts — fp16, fp8, int8, nvfp4, k8v4, k8v5 or f32, exactly as the engine declares them — with default and experimental markers. Models that arrive from the docs feed get their recommended formats automatically. The tuning wizard and quick setup no longer suggest a format the engine would refuse at load.`,
      ru: `### 🧩 KV-кэш: только то, что поддерживает модель

Селект KV в диалоге включения показывает лишь форматы кэша, которые принимает архитектура твоей модели: fp16, fp8, int8, nvfp4, k8v4, k8v5 или f32, с пометками «по умолчанию» и «экспериментально». Список берётся прямо из декларации движка. Модели, пришедшие из фида документации, автоматически получают свои рекомендованные форматы. Мастер настройки и быстрый сетап больше не предложат формат, который движок отвергнет при загрузке.`,
      es: `### 🧩 Caché KV: solo lo que admite tu modelo

El selector de KV del diálogo de activación ahora lista únicamente los formatos que acepta la arquitectura de tu modelo — fp16, fp8, int8, nvfp4, k8v4, k8v5 o f32, exactamente como los declara el motor — con marcas de predeterminado y experimental. Los modelos que llegan del feed de documentación reciben automáticamente sus formatos recomendados. El asistente de ajuste y la configuración rápida ya no sugieren un formato que el motor rechazaría al cargar.`,
      zh: `### 🧩 KV 缓存：只列出模型支持的格式

启用对话框中的 KV 选择器现在只显示你的模型架构实际接受的缓存格式——fp16、fp8、int8、nvfp4、k8v4、k8v5 或 f32，与引擎声明完全一致——并带有默认和实验性标记。从文档订阅源到来的新模型会自动获得其推荐格式。调优向导和快速配置不会再建议引擎在加载时拒绝的格式。`,
    },
  },
  {
    version: '1.3.2',
    notes: {
      en: `### 🔧 opencode integration works again

"Apply to opencode config" used to write a stale config shape the current opencode ignores — your local models never showed up there. It now writes the current schema and merges into your existing config: your keys, other providers and hand-added models stay untouched, old V1 blocks are migrated in place, and a config that does not parse is reported instead of overwritten. The engine key travels in an Authorization header; a key you set by hand is kept when LAN sharing is off.`,
      ru: `### 🔧 Интеграция с opencode снова работает

«Применить к конфигу opencode» писала устаревший формат конфига, который актуальный opencode игнорирует, — локальные модели там не появлялись. Теперь пишется актуальная схема, а запись мержится в существующий конфиг: твои ключи, другие провайдеры и вручную добавленные модели не трогаются, старые V1-блоки мигрируют на месте, а битый JSON сообщается как ошибка, а не перезаписывается. Ключ движка передаётся в Authorization-заголовке; ключ, заданный вручную, сохраняется при выключенном LAN-доступе.`,
      es: `### 🔧 La integración con opencode vuelve a funcionar

«Aplicar a la config de opencode» escribía un formato antiguo que el opencode actual ignora: tus modelos locales nunca aparecían. Ahora escribe el esquema vigente y combina con tu config existente: tus claves, otros proveedores y los modelos añadidos a mano quedan intactos, los bloques V1 antiguos se migran en el sitio, y una config que no se puede analizar se reporta en vez de sobrescribirse. La clave del motor viaja en la cabecera Authorization; una clave propia se conserva con el acceso LAN desactivado.`,
      zh: `### 🔧 opencode 集成恢复正常

「应用到 opencode 配置」以前写入的是过时格式，当前版本 opencode 会忽略它——本地模型一直不显示。现在写入当前模式，并与现有配置合并：你的键、其他提供商和手动添加的模型都不受影响，旧 V1 块就地迁移，无法解析的配置会报错而不是被覆盖。引擎密钥通过 Authorization 头传递；LAN 共享关闭时，你手动设置的密钥会保留。`,
    },
  },
  {
    version: '1.3.1',
    notes: {
      en: `### ✨ New models show up on their own

**Self-updating catalog** — the Models tab now syncs with the Basalt documentation: models the engine team publishes appear automatically, no app update needed. Mistral-5-Nano, Muse-Glimmer-1.5-30B and Hy4.1-flash are already visible; descriptions of freshly added models stay in English until translated.`,
      ru: `### ✨ Новые модели появляются сами

**Самообновление каталога** — вкладка «Модели» теперь синхронизируется с документацией Basalt: новые модели, которые выкладывает команда движка, появляются автоматически, без обновления приложения. Mistral-5-Nano, Muse-Glimmer-1.5-30B и Hy4.1-flash уже видны; описания свежих моделей пока на английском, пока не переведены.`,
      es: `### ✨ Los modelos nuevos aparecen automáticamente

**Catálogo autoactualizable** — la pestaña «Modelos» ahora se sincroniza con la documentación de Basalt: los modelos que publique el equipo del motor aparecen automáticamente, sin actualizar la aplicación. Mistral-5-Nano, Muse-Glimmer-1.5-30B y Hy4.1-flash ya están visibles; las descripciones de los modelos recién llegados quedan en inglés hasta que se traduzcan.`,
      zh: `### ✨ 新模型自动出现

**目录自动更新** — 「模型」标签页现在与 Basalt 文档同步：引擎团队发布的新模型会自动出现，无需更新应用。Mistral-5-Nano、Muse-Glimmer-1.5-30B 和 Hy4.1-flash 已经可见；新到模型的描述暂为英文，待翻译后补齐。`,
    },
  },
  {
    version: '1.3.0',
    notes: {
      en: `### ✨ RPM package, benchmark history, smarter document search

**RPM for Linux** — Fedora, openSUSE and other RPM-based distributions can now install Basalt Hub with a native package, alongside deb and AppImage.

**Benchmark history** — the Server tab keeps the last finished runs: date, model, speed and the delta against the run before it. Clear it with one button.

**Smarter document search** — answers with citations now rank chunks with BM25: rare terms count more than common words, and verbose chunks no longer win by sheer length.

**A new face** — the hexhub icon now ships in every package and is used for the window, the system tray and the sidebar logo as well.

**Linux window association** — desktop environments group the running window with the application entry again.`,
      ru: `### ✨ RPM-пакет, история тестов и умный поиск по документам

**RPM для Linux** — Fedora, openSUSE и другие RPM-дистрибутивы могут ставить Basalt Hub нативным пакетом, наравне с deb и AppImage.

**История тестов скорости** — вкладка «Сервер» хранит последние завершённые прогоны: дата, модель, скорость и разница с предыдущим прогоном. Очистить — одной кнопкой.

**Умный поиск по документам** — ответы с цитатами теперь ранжируются по BM25: редкие термины весят больше общих слов, длинные болтливые фрагменты больше не выигрывают за счёт объёма.

**Новое лицо** — иконка hexhub теперь едет в каждом пакете и используется для окна, системного трея и логотипа в сайдбаре.

**Связь окна с приложением в Linux** — десктоп-окружения снова группируют рабочее окно с записью приложения в меню.`,
      es: `### ✨ Paquete RPM, historial de pruebas y búsqueda de documentos más inteligente

**RPM para Linux** — Fedora, openSUSE y otras distribuciones RPM ya instalan Basalt Hub con un paquete nativo, junto a deb y AppImage.

**Historial de pruebas** — la pestaña «Servidor» guarda las últimas ejecuciones finalizadas: fecha, modelo, velocidad y la diferencia frente a la anterior. Se borra con un botón.

**Búsqueda de documentos más inteligente** — las respuestas con citas ordenan los fragmentos con BM25: los términos raros pesan más que las palabras comunes y los fragmentos verbosos ya no ganan por longitud.

**Una nueva cara** — el icono hexhub ahora viaja en cada paquete y también se usa en la ventana, en la bandeja del sistema y en el logotipo de la barra lateral.

**Asociación de ventana en Linux** — los entornos de escritorio vuelven a agrupar la ventana en ejecución con su entrada de aplicación.`,
      zh: `### ✨ RPM 包、基准测试历史与更聪明的文档搜索

**Linux RPM 包** — Fedora、openSUSE 等 RPM 发行版现在可以用原生包安装 Basalt Hub，与 deb 和 AppImage 并列。

**基准测试历史** — 「服务器」标签页保存最近完成的运行记录：日期、模型、速度，以及与上一次运行的差值。一键清除。

**更聪明的文档搜索** — 带引用的回答现在使用 BM25 排序：稀有词比常见词权重更高，冗长的片段不再靠长度取胜。

**新面孔** — hexhub 图标现在随每个安装包发布，并用于窗口、系统托盘和侧边栏标志。

**Linux 窗口关联** — 桌面环境重新将运行中的窗口与应用条目归组。`,
    },
  },
  {
    version: '1.2.0',
    notes: {
      en: `### ✨ Seven new features in one release

**Set it up for me** — a new card on the Models tab picks the best model and settings for your machine: answer two questions (use case, speed vs. quality), press one button, and the app downloads and enables the right model.

**Chat with your documents** — pick a folder of .txt, .md or .pdf files from the chat's 📄 panel; the app indexes it on your device, and answers can quote the documents with source citations. Everything stays local.

**Web chat from your phone** — with local network sharing on, the hub serves a phone-friendly chat page: open the address on any device in the network, enter the API key from the Server tab. No installation. Answers arrive formatted — headings, lists, tables and code blocks.

**Model update alerts** — the app notices when a Hugging Face author updates a model file you use, and offers a re-download on the Models page.

**Token usage stats** — conversations show their token usage (sidebar and chat header), with the input/output split.

**Light theme** — Settings → Appearance switches the whole app between dark and light; the orange accent stays in both.

**Faster startup** — the app is split into smaller chunks: the window opens faster and loads only what you need.`,
      ru: `### ✨ Семь новых функций одним релизом

**Настроить за меня** — новая карточка на вкладке «Модели» сама подбирает модель и параметры под вашу машину: ответьте на два вопроса (сценарий, скорость или качество), нажмите одну кнопку — приложение скачает и включит подходящую модель.

**Общение с документами** — выберите папку с .txt, .md или .pdf в панели 📄 чата: приложение проиндексирует её на вашем устройстве, а ответы смогут цитировать документы со ссылками на источники. Всё остаётся локально.

**Веб-чат с телефона** — при включённом доступе по локальной сети Hub поднимает страницу чата, удобную для телефона: откройте адрес на любом устройстве в сети и введите API-ключ со вкладки «Сервер». Без установки. Ответы приходят оформленными: заголовки, списки, таблицы и блоки кода.

**Оповещения об обновлениях моделей** — приложение замечает, когда автор репозитория Hugging Face обновил файл модели, которым вы пользуетесь, и предлагает скачать его заново на вкладке «Модели».

**Статистика токенов** — диалоги показывают расход токенов (в сайдбаре и в шапке чата) с разделением на входные и выходные.

**Светлая тема** — Настройки → Оформление переключает всё приложение между тёмной и светлой; оранжевый акцент сохраняется в обеих.

**Более быстрый запуск** — код приложения разбит на небольшие части: окно открывается быстрее и загружает только необходимое.`,
      es: `### ✨ Siete funciones nuevas en un solo lanzamiento

**Configúralo por mí** — una tarjeta nueva en la pestaña «Modelos» elige el mejor modelo y los ajustes para tu máquina: responde dos preguntas (uso, velocidad o calidad), pulsa un botón y la app descarga y activa el modelo adecuado.

**Habla con tus documentos** — elige una carpeta con archivos .txt, .md o .pdf desde el panel 📄 del chat: la app la indexa en tu dispositivo y las respuestas pueden citar los documentos con referencias a la fuente. Todo queda local.

**Chat web desde el móvil** — con el acceso por red local activado, el Hub sirve una página de chat cómoda para el móvil: ábrela en cualquier dispositivo de la red e introduce la clave API de la pestaña «Servidor». Sin instalación. Las respuestas llegan con formato: encabezados, listas, tablas y bloques de código.

**Avisos de actualizaciones de modelos** — la app nota cuando el autor de un repositorio de Hugging Face actualiza un archivo de modelo que usas, y ofrece volver a descargarlo en la página «Modelos».

**Estadísticas de tokens** — las conversaciones muestran su consumo de tokens (en la barra lateral y la cabecera del chat), con el desglose de entrada/salida.

**Tema claro** — Ajustes → Apariencia cambia toda la app entre oscuro y claro; el acento naranja se mantiene en ambos.

**Arranque más rápido** — el código de la app se divide en piezas más pequeñas: la ventana se abre más rápido y carga solo lo necesario.`,
      zh: `### ✨ 一个版本，七项新功能

**帮我配置** — 「模型」标签页新增一张卡片，为你的机器挑选最佳模型和参数：回答两个问题（用途、速度还是质量），按一个按钮，应用就会下载并启用合适的模型。

**与文档对话** — 在聊天的 📄 面板中选择 .txt、.md 或 .pdf 文件夹：应用会在你的设备上索引，回答可以引用文档并注明来源。全部在本地完成。

**手机网页聊天** — 开启局域网共享后，Hub 会提供一个适合手机的聊天页面：在局域网中的任意设备上打开地址，输入「服务器」标签页中的 API 密钥。无需安装。回答带有排版：标题、列表、表格和代码块。

**模型更新提醒** — 当 Hugging Face 仓库作者更新了你正在使用的模型文件时，应用会察觉，并在「模型」页面提供重新下载。

**Token 用量统计** — 对话会显示 token 用量（侧栏和聊天头部），并区分输入/输出。

**浅色主题** — 设置 → 外观可在深色和浅色之间切换整个应用；橙色强调色在两种主题中都保留。

**更快启动** — 应用代码拆分为更小的块：窗口打开更快，只加载需要的部分。`,
    },
  },
  {
    version: '1.1.3',
    notes: {
      en: `### 📊 Sidebar VRAM numbers are real GiB now

The sidebar mini-stats showed VRAM as raw bytes under a GiB label: on a 16 GB card it read "15551080.0/16694272.0 GiB". The engine reports those values in bytes; the sidebar was dividing them by 1024 as if they were MiB. They are converted correctly now: the same card reads "14.8/15.9 GiB".`,
      ru: `### 📊 Числа VRAM в сайдбаре — теперь честные GiB

Мини-статистика в сайдбаре показывала видеопамять сырыми байтами с подписью GiB: на 16-гиговой карте читалось «15551080.0/16694272.0 GiB». Движок отдаёт эти значения в байтах, а сайдбар делил их на 1024, будто это мибибайты. Теперь конвертация правильная: та же карта показывает «14.8/15.9 GiB».`,
      es: `### 📊 Los números de VRAM de la barra lateral ya son GiB reales

Las mini-métricas de la barra lateral mostraban la VRAM como bytes sin convertir bajo una etiqueta de GiB: en una tarjeta de 16 GB se leía «15551080.0/16694272.0 GiB». El motor notifica esos valores en bytes, pero la barra los dividía por 1024 como si fueran MiB. Ahora la conversión es correcta: la misma tarjeta marca «14.8/15.9 GiB».`,
      zh: `### 📊 侧栏 VRAM 数字现在是真正的 GiB

侧栏的迷你统计把显存显示为原始字节数，却标着 GiB：16 GB 显卡上显示成「15551080.0/16694272.0 GiB」。引擎以字节报告这些数值，侧栏却当成 MiB 除以 1024。现在转换正确了：同一块显卡显示「14.8/15.9 GiB」。`,
    },
  },
  {
    version: '1.1.2',
    notes: {
      en: `### 🔧 Engine updates verify signatures again

Updating the engine (e.g. to Basalt 0.10.0) could fail with "Could not verify the release manifest signature" even though the release itself was perfectly fine. Two bugs are fixed:

- The BLAKE2b hash used by release signatures was missing from the app's crypto library, so the signature check could never run inside the app at all. The hash is now implemented in the app itself.
- The manifest and its signature were downloaded through the resumable-download machinery — a leftover partial file from an interrupted earlier attempt could corrupt them. They are now fetched fresh in one pass.

The 0.10.0 release itself is fine — its signature verifies.`,
      ru: `### 🔧 Обновление движка снова корректно проверяет подпись

Обновление движка (например, до Basalt 0.10.0) могло завершаться ошибкой «Не удалось проверить подпись манифеста релиза», даже когда с самим релизом всё в порядке. Исправлены две ошибки:

- В криптобиблиотеке приложения отсутствовал хеш BLAKE2b, которым подписываются релизы, — проверка подписи внутри приложения просто не могла выполниться. Теперь этот хеш вычисляется встроенным кодом приложения.
- Манифест и подпись качались через механизм докачки — остаток от прерванной прошлой попытки мог их испортить. Теперь они скачиваются сразу и начисто.

Сам релиз 0.10.0 в порядке — его подпись сходится.`,
      es: `### 🔧 Las actualizaciones del motor vuelven a verificar la firma

Actualizar el motor (p. ej. a Basalt 0.10.0) podía fallar con «No se pudo verificar la firma del manifiesto de lanzamiento» aunque el lanzamiento estuviera perfectamente bien. Se arreglan dos errores:

- A la biblioteca criptográfica de la app le faltaba el hash BLAKE2b que usan las firmas de lanzamiento, así que la verificación de la firma no podía ejecutarse dentro de la app en absoluto. El hash ahora está implementado en la propia app.
- El manifiesto y su firma se descargaban con la mecánica de reanudación: un resto de un intento anterior interrumpido podía corromperlos. Ahora se descargan de una pasada, limpia.

El lanzamiento 0.10.0 en sí está bien: su firma verifica.`,
      zh: `### 🔧 引擎更新重新正确校验签名

升级引擎（例如升级到 Basalt 0.10.0）可能失败并报「无法验证发布清单签名」，即使发布本身完全正常。修复了两个错误：

- 应用的加密库缺少发布签名所用的 BLAKE2b 哈希——签名校验在应用内根本无从执行。现在该哈希由应用内置代码计算。
- 清单和签名通过断点续传机制下载——上次中断尝试留下的残留文件可能将其损坏。现在它们一次性干净下载。

0.10.0 发布本身没有问题——签名能通过校验。`,
    },
  },
  {
    version: '1.1.1',
    notes: {
      en: `### 💬 Replies no longer cut short

Chat replies were capped at 2048 tokens by default — long answers stopped mid-sentence. The default is now 32768 tokens, the maximum in the picker (the old picker topped out at 8192). You can still tune it in **Parameters → Max tokens**.`,
      ru: `### 💬 Ответы больше не обрываются

Ответы чата были ограничены 2048 токенами по умолчанию — длинные ответы обрывались на полуслове. Теперь по умолчанию 32768 токенов — максимум в выпадашке (раньше потолок был 8192). По-прежнему настраивается в **Parameters → Max tokens**.`,
      es: `### 💬 Las respuestas ya no se cortan

Las respuestas del chat estaban limitadas a 2048 tokens por defecto: las respuestas largas se detenían a mitad de frase. Ahora el valor por defecto es de 32768 tokens, el máximo del selector (antes el tope era 8192). Sigues pudiendo ajustarlo en **Parameters → Max tokens**.`,
      zh: `### 💬 回复不再被截断

聊天回复默认被限制在 2048 个 token，长回答会说到一半就停。现在默认是 32768 个 token——选择器的最大值（此前上限只有 8192）。仍可在 **Parameters → Max tokens** 中调整。`,
    },
  },
  {
    version: '1.1.0',
    notes: {
      en: `### 🛡 Engine downloads are verified now

Every download is checked before it touches your disk: the engine release archive against the upstream minisign signature (a pinned Ed25519 key), the Python toolchain archive against its SHA-256. A mismatch aborts the install — a tampered or corrupted file can never get extracted.

### ★ Best pack for your machine, plus scenario presets

The Models tab now marks with a ★ which pack actually fits your hardware best — computed from your VRAM, RAM and NVMe, the same honest math as the fit badges. Below it, four scenario presets: **Coding**, **Vision**, **Chat** and **Roleplay**, each with a curated pack. Pick one and the Hub downloads the right file for you.

### 💬 Chat: export and an honest context meter

Any conversation can be exported from the sidebar as Markdown or JSON. The context meter now counts the tokens the engine itself reports — the number is real, not an estimate.

### 🏁 Benchmark leaderboard (opt-in)

The Server tab can share benchmark results to a public leaderboard: off by default, anonymous, no personal data — just model, GPU, engine version and speed. **Share** opens a prefilled GitHub issue you review before sending; **View** shows the top 10 right in the app.

### 🐧 Linux: one-line install

\`\`\`
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
\`\`\`

The script picks the .deb when apt is available, otherwise installs the AppImage into \`~/.local/bin\` with a desktop entry — and verifies the download's integrity either way.

### 🐛 Fixed

- Switching conversations mid-reply no longer corrupts messages — the switch waits for the reply to finish.
- A stalled self-update download no longer spins forever: a 30 s watchdog reports a clear error instead.
- The sidebar VRAM readout showed «0.0 GB» — now it shows real GiB numbers.
- Restarting the engine waits for the actual stop instead of a fixed pause.
- A corrupt settings file falls back to defaults instead of breaking the app.
- Security hardening: model downloads cannot leave the models folder, only http(s)/mailto links open outside the app, and secret files are written with owner-only permissions.`,
      ru: `### 🛡 Загрузки движка теперь проверяются

Каждый архив проверяется до того, как коснётся диска: релиз движка — по minisign-подписи (Ed25519, закреплённый ключ), архив Python-окружения — по SHA-256. Несовпадение прерывает установку — подделанный или побитый файл не распакуется.

### ★ Лучшая упаковка для твоей машины + пресеты сценариев

Вкладка Models помечает ★, какая упаковка реально лучше всего ляжет на твоё железо — по тем же честным расчётам из VRAM, RAM и NVMe, что и бейджи размещения. Ниже — четыре пресета сценариев: **Coding**, **Vision**, **Chat** и **Roleplay**, у каждого своя подобранная упаковка. Выбираешь — Hub сам скачивает нужный файл.

### 💬 Чат: экспорт и честный контекст

Любой разговор выгружается из сайдбара в Markdown или JSON. Шкала контекста считает токены, которые сообщает сам движок, — цифра настоящая, а не оценка.

### 🏁 Лидборд бенчмарков (по желанию)

Вкладка Server умеет делиться результатами бенчмарка в публичный лидерборд: по умолчанию выключено, анонимно, без личных данных — только модель, GPU, версия движка и скорость. **Share** открывает заполненный GitHub issue — отправить можно после проверки из браузера; **View** показывает топ-10 прямо в приложении.

### 🐧 Linux: установка в одну строку

\`\`\`
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
\`\`\`

Скрипт сам выбирает .deb, когда есть apt, иначе ставит AppImage в \`~/.local/bin\` с записью в меню — и в обоих случаях проверяет целостность загрузки.

### 🐛 Исправлено

- Переключение чата во время ответа больше не портит сообщения — переключение подождёт окончания ответа.
- Зависшая загрузка апдейта больше не крутится вечно: watchdog на 30 с и понятная ошибка.
- Сайдбар показывал «0.0 GB» видеопамяти — теперь честные GiB.
- Перезапуск движка ждёт реальной остановки вместо фиксированной паузы.
- Повреждённый файл настроек откатывается к дефолтам, а не роняет приложение.
- Усиление безопасности: загрузки моделей не выходят пределы папки моделей, наружу открываются только http(s)/mailto-ссылки, секретные файлы пишутся с правами только владельца.`,
      es: `### 🛡 Las descargas del motor ahora se verifican

Cada archivo se comprueba antes de tocar el disco: el lanzamiento del motor contra la firma minisign de origen (clave Ed25519 fijada) y el entorno de Python contra su SHA-256. Si algo no coincide, la instalación se aborta: un archivo manipulado o dañado nunca se extrae.

### ★ El mejor paquete para tu máquina, y presets de escenario

La pestaña Models marca con ★ qué paquete encaja mejor de verdad en tu hardware — con la misma cuenta honesta de VRAM, RAM y NVMe que los badges de encaje. Debajo hay cuatro presets de escenario: **Coding**, **Vision**, **Chat** y **Roleplay**, cada uno con su paquete elegido. Elige uno y el Hub descarga el archivo correcto por ti.

### 💬 Chat: exportación y un medidor de contexto honesto

Cualquier conversación se exporta desde la barra lateral a Markdown o JSON. El medidor de contexto ahora cuenta los tokens que reporta el propio motor: la cifra es real, no una estimación.

### 🏁 Clasificación de benchmarks (opt-in)

La pestaña Server puede compartir resultados del benchmark en una clasificación pública: desactivada por defecto, anónima y sin datos personales — solo modelo, GPU, versión del motor y velocidad. **Share** abre un issue de GitHub precargado que revisas antes de enviar; **View** muestra el top 10 dentro de la app.

### 🐧 Linux: instalación en una línea

\`\`\`
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
\`\`\`

El script elige el .deb cuando hay apt; si no, instala el AppImage en \`~/.local/bin\` con entrada de menú — y verifica la integridad de la descarga en ambos casos.

### 🐛 Corregido

- Cambiar de conversación durante una respuesta ya no corrompe los mensajes: el cambio espera a que termine.
- Una descarga de actualización estancada ya no gira para siempre: un watchdog de 30 s reporta un error claro.
- La lectura de VRAM de la barra lateral mostraba «0.0 GB» — ahora muestra GiB reales.
- Reiniciar el motor espera la parada real en vez de una pausa fija.
- Un archivo de ajustes corrupto vuelve a los valores por defecto en vez de romper la app.
- Endurecimiento de seguridad: las descargas de modelos no pueden salir de la carpeta de modelos, hacia fuera solo se abren enlaces http(s)/mailto, y los archivos secretos se escriben con permisos de solo propietario.`,
      zh: `### 🛡 引擎下载现在会验证

每个压缩包在落盘前都会校验：引擎发布包对照上游 minisign 签名（固定的 Ed25519 密钥），Python 环境包对照 SHA-256。不匹配即中止安装——被篡改或损坏的文件绝不会解压。

### ★ 最适合你机器的模型包 + 场景预设

Models 页会用 ★ 标出在你的硬件上真正最合适的模型包——用和适配徽章相同的诚实算法，基于你的 VRAM、RAM 和 NVMe 计算。下面有四个场景预设：**Coding**、**Vision**、**Chat** 和 **Roleplay**，每个都配好了模型包。选一个，Hub 会自动下载对应文件。

### 💬 聊天：导出与诚实的上下文计量

任何对话都能从侧栏导出为 Markdown 或 JSON。上下文计量现在按引擎自报的 token 数计算——数字是真实的，不是估算。

### 🏁 基准测试排行榜（可选加入）

Server 页可以把基准测试结果分享到公开排行榜：默认关闭、匿名、不含个人数据——只有模型、GPU、引擎版本和速度。**Share** 会打开预填好的 GitHub issue，发送前可以先检查；**View** 在应用内显示前十。

### 🐧 Linux：一行命令安装

\`\`\`
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
\`\`\`

有 apt 时脚本会自动选择 .deb，否则把 AppImage 装到 \`~/.local/bin\` 并创建菜单项——两种情况都会校验下载完整性。

### 🐛 修复

- 回复进行中切换会话不会再弄乱消息——切换会等当前回复结束。
- 更新下载卡住不再无限转圈：30 秒 watchdog 会给出明确报错。
- 侧栏曾显示「0.0 GB」显存——现在显示真实的 GiB。
- 重启引擎会等待真正停止，而不是固定暂停。
- 损坏的配置文件会回退到默认值，而不是让应用崩溃。
- 安全加固：模型下载无法逃出模型文件夹；对外只打开 http(s)/mailto 链接；机密文件以仅所有者可读写的权限写入。`,
    },
  },
  {
    version: '1.0.3',
    notes: {
      en: `### 📜 Changelog you can actually catch up on

The "What's new" modal now shows every release you missed, not just the latest one: skip a version and the next update greets you with all the blocks in between, newest first. And whenever you're curious, **Settings → Changelog** opens the full release history in your language — no GitHub round trip.`,
      ru: `### 📜 Ченджлог, по которому можно догнать пропущенное

Модалка «what's new» теперь показывает все пропущенные релизы, а не только последний: пропусти версию — и следующее обновление встретит тебя всеми блоками подряд, новые сверху. А когда захочется просто полистать — **Settings → Changelog**: полная история релизов на языке интерфейса, без похода на GitHub.`,
      es: `### 📜 Un registro de cambios que permite ponerse al día

El modal «what's new» ahora muestra todos los lanzamientos que te perdiste, no solo el último: si te saltas una versión, la siguiente actualización te recibirá con todos los bloques intermedios, del más nuevo al más antiguo. Y cuando quieras hojearla, **Settings → Changelog** abre el historial completo de lanzamientos en tu idioma, sin ir a GitHub.`,
      zh: `### 📜 更新日志：可以补上看漏的版本

「What's new」弹窗现在会显示你错过的所有版本，而不只是最新一个：跳过某个版本后，下次更新会用中间的所有区块迎接你，从新到旧排列。想随时翻阅的话，**Settings → Changelog** 会以你的语言打开完整的发布历史，不用去 GitHub。`,
    },
  },
  {
    version: '1.0.2',
    notes: {
      en: `### 🔄 Engine update actually updates now

Updates used to extract the new release into a nested folder next to the old install, so the hub kept reporting an update available forever. The new release is now staged in a temp dir, flattened there and merged over the old tree entry by entry — your venv, tools and config files stay untouched. The server is stopped while the engine binary is swapped and started again right after: Windows refuses to overwrite a running executable. Release folders left behind by older buggy updates are cleaned up automatically.`,
      ru: `### 🔄 Обновление движка теперь действительно обновляет

Раньше обновление распаковывало новый релиз вложенной папкой рядом со старой установкой, и hub вечно сообщал, что обновление доступно. Теперь новый релиз распаковывается во временную папку, разворачивается там и накладывается на старое дерево по записям — твои venv, tools и конфиги не трогаются. Сервер останавливается на время подмены бинарника движка и сразу поднимается обратно: Windows не даёт перезаписать работающий exe. Вложенные папки релизов от старых багованных обновлений вычищаются сами.`,
      es: `### 🔄 La actualización del motor ya actualiza de verdad

Antes, la actualización extraía el nuevo lanzamiento en una carpeta anidada junto a la instalación antigua, y el hub informaba de una actualización disponible por siempre. Ahora el nuevo lanzamiento se prepara en un directorio temporal, se aplana allí y se combina sobre el árbol antiguo entrada por entrada: tu venv, tus tools y tu configuración no se tocan. El servidor se detiene mientras se sustituye el binario del motor y se vuelve a iniciar justo después: Windows no permite sobrescribir un ejecutable en marcha. Las carpetas de lanzamiento sobrantes de actualizaciones antiguas con error se limpian automáticamente.`,
      zh: `### 🔄 引擎更新现在真的会更新了

以前更新会把新版本解压到旧安装旁边的嵌套文件夹里，hub 会永远提示有可用更新。现在新版本先解压到临时目录、在那里展开，再逐条合并覆盖旧目录树——你的 venv、tools 和配置不会被碰。替换引擎二进制期间服务器会停止，随后立即重启：Windows 不允许覆盖正在运行的 exe。旧版有缺陷更新留下的嵌套发布文件夹会自动清理。`,
    },
  },
  {
    version: '1.0.1',
    notes: {
      en: `### 📦 Where does it land? Pack badges got honest

The Models tab no longer just says "fits" or "too big". Each pack now shows its real placement on your machine — for example **VRAM 15.7 + RAM 18.7 GB**, or **VRAM 15.7 + RAM 51.5 + NVMe 3.1 GB** when the cold experts live on SSD. Green means the whole pack fits in VRAM, yellow means part spills to RAM, red means it needs NVMe (or does not fit at all).

### ⏳ Loading status tells the truth

While the engine loads the model, the Hub now shows the real progress ("Loading model… 42%") instead of claiming the server is ready too early. Older engines without progress reporting still work.`,
      ru: `### 📦 Куда ляжет? Бейджи упаковок стали честными

Вкладка Models больше не ограничивается «влезет / не влезет». Теперь каждая упаковка показывает реальное размещение на твоей машине — например **VRAM 15.7 + RAM 18.7 GB**, а если холодные эксперты живут на SSD, то **VRAM 15.7 + RAM 51.5 + NVMe 3.1 GB**. Зелёный — всё в VRAM, жёлтый — часть уходит в RAM, красный — нужен NVMe (или не влезает вовсе).

### ⏳ Статус загрузки теперь честный

Пока движок грузит модель, Hub показывает реальный прогресс («Модель загружается… 42%») вместо преждевременного «сервер готов». Старые движки без отчёта о прогрессе продолжают работать.`,
      es: `### 📦 ¿Dónde aterriza? Las insignias de paquetes son honestas

La pestaña Models ya no se limita a «cabe / no cabe». Ahora cada paquete muestra su colocación real en tu equipo — por ejemplo **VRAM 15.7 + RAM 18.7 GB**, o **VRAM 15.7 + RAM 51.5 + NVMe 3.1 GB** cuando los expertos fríos viven en el SSD. Verde significa que el paquete entero cabe en la VRAM, amarillo que parte se derrama a la RAM y rojo que necesita NVMe (o no cabe).

### ⏳ El estado de carga dice la verdad

Mientras el motor carga el modelo, el Hub ahora muestra el progreso real («Cargando el modelo… 42%») en vez de decir que el servidor está listo demasiado pronto. Los motores antiguos sin informe de progreso siguen funcionando.`,
      zh: `### 📦 放在哪里？安装包徽章更诚实了

Models 标签页不再只说「放得下 / 放不下」。现在每个安装包都会显示它在你的机器上的真实分布——例如 **VRAM 15.7 + RAM 18.7 GB**，如果冷专家在 SSD 上，则显示 **VRAM 15.7 + RAM 51.5 + NVMe 3.1 GB**。绿色表示整个包都进显存，黄色表示部分溢出到内存，红色表示需要 NVMe（或者根本放不下）。

### ⏳ 加载状态说实话

引擎加载模型时，Hub 现在会显示真实进度（「正在加载模型… 42%」），而不是过早地声称服务器已就绪。没有进度报告的旧引擎仍然可用。`,
    },
  },
  {
    version: '1.0.0',
    notes: {
      en: `### 🎉 1.0 — ready for daily use

From zero to chat in one app: install the engine, download a model, talk to it, expose the API to your other devices — all through the UI, no terminal required.

### 🛠 One-click repair

A broken Python environment used to mean reading logs. Now the readiness check offers a **Repair** button: uv sync runs right inside the app, with progress and cancel. FFmpeg installs in one click too, and for drivers/CUDA the app opens the exact download page.

### 🎛 Tuning wizard

New **Tune my setup** button on the Server tab. Answer two questions — what you use the model for, and what you value more, speed or quality — and get per-model suggestions derived from your VRAM and RAM: KV quantization, context size, parallel requests, vision. Apply in one click. Vision is only ever upgraded, never silently disabled.

### 🔒 LAN, but honest

The Server card now shows what is really true: **0.0.0.0** when the engine is genuinely shared on your network, **127.0.0.1** when it is loopback-only. A "shared on LAN" badge, one-click-copy firewall rule — and a fail-closed key: if the key file cannot be written, the engine never goes on the network.

### 🐛 Fixed

Model descriptions now follow the UI language (all four), and fresh chats no longer show a fake "compacted into a summary" divider.`,
      ru: `### 🎉 1.0 — готов к повседневной работе

От нуля до чата в одном приложении: установи движок, скачай модель, общайся с ней, открой API для остальных устройств — всё через UI, без терминала.

### 🛠 Починка в один клик

Сломанное Python-окружение больше не заставит читать логи. Теперь проверка готовности предлагает кнопку **Repair**: uv sync запускается прямо в приложении, с прогрессом и отменой. FFmpeg ставится тоже в один клик, а для драйверов/CUDA приложение открывает нужную страницу загрузки.

### 🎛 Мастер настройки

Новая кнопка **Tune my setup** на вкладке Server. Ответь на два вопроса — для чего ты используешь модель и что важнее, скорость или качество — и получи предложения по каждой модели из твоих VRAM и RAM: квантование KV, размер контекста, параллельные запросы, зрение. Применить — один клик. Зрение только улучшается и никогда не выключается молча.

### 🔒 LAN — но честно

Карточка Server теперь показывает, что происходит на самом деле: **0.0.0.0**, когда движок реально открыт в сеть, и **127.0.0.1**, когда только локально. Бейдж «shared on LAN», правило для файрвола в один клик — и ключ в режиме fail-closed: если ключевой файл не записался, движок не выходит в сеть.

### 🐛 Исправлено

Описания моделей теперь следуют языку интерфейса (все четыре), и в новых чатах больше нет фальшивого разделителя «compacted into a summary».`,
      es: `### 🎉 1.0 — listo para el uso diario

De cero a chat en una sola app: instala el motor, descarga un modelo, chatea y expón la API a tus otros dispositivos — todo desde la UI, sin terminal.

### 🛠 Reparación en un clic

Un entorno de Python roto ya no exige leer logs. La comprobación de preparación ofrece ahora un botón **Repair**: uv sync se ejecuta dentro de la app, con progreso y cancelación. FFmpeg se instala en un clic, y para drivers/CUDA la app abre la página de descarga exacta.

### 🎛 Asistente de ajuste

Nuevo botón **Tune my setup** en la pestaña Server. Responde dos preguntas — para qué usas el modelo y qué valoras más, velocidad o calidad — y recibe sugerencias por modelo derivadas de tu VRAM y RAM: cuantización KV, contexto, peticiones en paralelo, visión. Se aplica en un clic. La visión solo se mejora; nunca se desactiva en silencio.

### 🔒 LAN, pero honesta

La tarjeta Server ahora muestra lo que es cierto: **0.0.0.0** cuando el motor realmente está compartido en tu red y **127.0.0.1** cuando solo es local. Insignia "shared on LAN", regla de firewall copiable en un clic — y una clave fail-closed: si el archivo de clave no se puede escribir, el motor nunca sale a la red.

### 🐛 Corregido

Las descripciones de los modelos ahora siguen el idioma de la UI (los cuatro), y los chats nuevos ya no muestran un divisor falso "compacted into a summary".`,
      zh: `### 🎉 1.0 —— 可以放心天天用了

一个应用从零到聊天：安装引擎、下载模型、直接对话、把 API 开放给其他设备——全部在 UI 里完成，不用终端。

### 🛠 一键修复

Python 环境坏了不用再翻日志。就绪检查现在提供 **Repair** 按钮：uv sync 直接在应用内运行，带进度和取消。FFmpeg 也是一键安装；驱动/CUDA 会打开对应的下载页面。

### 🎛 调优向导

Server 标签页新增 **Tune my setup** 按钮。回答两个问题——你用模型做什么、更看重速度还是质量——就能得到基于你的 VRAM 和 RAM 推导的每个模型的建议：KV 量化、上下文大小、并行请求、视觉。一键应用。视觉只会升级，绝不会悄悄关闭。

### 🔒 LAN——但说实话

Server 卡片现在显示真实情况：引擎真正共享到网络时是 **0.0.0.0**，仅本地时是 **127.0.0.1**。「shared on LAN」徽章、一键复制的防火墙规则——以及 fail-closed 密钥：密钥文件写不进去时，引擎绝不会进入网络。

### 🐛 修复

模型描述现在跟随界面语言（四种语言），新聊天不再显示假的「compacted into a summary」分隔条。`,
    },
  },
  {
    version: '0.9.0',
    notes: {
      en: `### 🎯 Will it fit? Now you can tell before downloading

The Models tab compares every pack against your machine: **fits VRAM**, **partly in RAM** (MoE experts fall back to RAM — works, but slower) or **too big**. The top line shows your VRAM + RAM totals.

### 🧠 See where the model really lives

New **Memory layout** card on the Server tab: VRAM used by the engine, GiB of MoE experts sitting in RAM, KV-cache quantization — with an honest verdict and a spill warning.

### 🛠 Diagnostic report in one click

**Help → Copy diagnostic report**: app, OS, GPU, engine, server logs and settings as a single text — perfect for bug reports. API keys stay masked and prompt contents never leave the machine.

### 🔌 Connect your code editor

The Integrations tab gains **Cline**, **Continue** and **Cursor**: verified setup steps and copy-ready configs for the local OpenAI-compatible endpoint.

### 💬 Long chats no longer hit the context wall

When a conversation approaches the model's context limit, older messages are compacted into a summary automatically. The full history stays in the chat and on disk — only what is sent to the model shrinks.`,
      ru: `### 🎯 Влезет ли? Теперь видно до скачивания

Вкладка Models сравнивает каждую упаковку с твоей машиной: **влезет в VRAM**, **частично в RAM** (MoE-эксперты уходят в RAM — работает, но медленнее) или **не хватит памяти**. Сверху — сколько у тебя VRAM + RAM.

### 🧠 Видно, где реально живёт модель

Новая карточка **Memory layout** на вкладке Server: сколько VRAM занято движком, сколько GiB MoE-экспертов в RAM, квантование KV-кэша — с честным вердиктом и предупреждением о spill.

### 🛠 Диагностика в один клик

**Help → Copy diagnostic report**: приложение, ОС, GPU, движок, логи сервера и настройки одним текстом — идеально для баг-репортов. Ключи замаскированы, содержимое промптов никуда не уходит.

### 🔌 Подключи свой редактор

На вкладке интеграций появились **Cline**, **Continue** и **Cursor**: проверенные шаги настройки и копируемые конфиги для локального OpenAI-совместимого эндпоинта.

### 💬 Длинные чаты больше не упираются в контекст

Когда диалог приближается к лимиту контекста модели, старые сообщения автоматически сворачиваются в резюме. Полная история остаётся в чате и на диске — сжимается только то, что уходит модели.`,
      es: `### 🎯 ¿Cabrá? Ahora se sabe antes de descargar

La pestaña Models compara cada paquete con tu equipo: **cabe en la VRAM**, **parcial en RAM** (los expertos MoE pasan a la RAM: funciona, pero más lento) o **no cabe**. Arriba se muestran tus totales de VRAM + RAM.

### 🧠 Dónde vive realmente el modelo

Nueva tarjeta **Memory layout** en la pestaña Server: VRAM usada por el motor, GiB de expertos MoE en la RAM y cuantización del KV, con un veredicto honesto y aviso de spill.

### 🛠 Diagnóstico en un clic

**Help → Copy diagnostic report**: app, SO, GPU, motor, logs del servidor y ajustes en un solo texto — perfecto para reportar errores. Las claves quedan enmascaradas y el contenido de los prompts nunca sale del equipo.

### 🔌 Conecta tu editor de código

La pestaña de integraciones añade **Cline**, **Continue** y **Cursor**: pasos verificados y configs listas para copiar del endpoint local compatible con OpenAI.

### 💬 Los chats largos ya no chocan con el límite de contexto

Cuando una conversación se acerca al límite de contexto del modelo, los mensajes antiguos se compactan automáticamente en un resumen. El historial completo queda en el chat y en el disco; solo se reduce lo que se envía al modelo.`,
      zh: `### 🎯 放得下吗？下载前就知道

Models 标签页会把每个安装包与你的机器对比：**显存放得下**、**部分进 RAM**（MoE 专家落入 RAM——能用，但较慢）或**放不下**。顶部显示你的显存 + 内存总量。

### 🧠 模型到底住在哪里

Server 标签页新增 **Memory layout** 卡片：引擎占用的显存、多少 GiB MoE 专家在 RAM、KV 缓存量化——附诚实结论和 spill 警告。

### 🛠 一键诊断报告

**Help → Copy diagnostic report**：应用、系统、GPU、引擎、服务器日志和设置合成一段文本——报错求助必备。密钥自动掩码，提示词内容绝不离开本机。

### 🔌 连接你的代码编辑器

集成标签页新增 **Cline**、**Continue** 和 **Cursor**：经文档核实的配置步骤和可复制的配置，指向本地 OpenAI 兼容端点。

### 💬 长聊不再撞上下文上限

当对话接近模型上下文上限时，旧消息会自动压缩为摘要。完整历史保留在聊天和磁盘里——只有发给模型的部分会缩小。`,
    },
  },
  {
    version: '0.8.1',
    notes: {
      en: `### ⚡ Benchmark: now a real soak test

The old test took a couple of seconds and proved nothing. Now:

- **Pick the duration** — 30 s, 2 min (default) or 5 min under continuous load.
- **GPU watch** — temperature, peak power and throttling, sampled every 2 seconds.
- **Live progress** with a Stop button — partial results are kept when you end early.
- **Honest numbers** — a diverse long-form workload, just like a real conversation.

### Fixed: live metrics with engine 0.8.0

Engine 0.8.0 started protecting \`/metrics\` with the API key. The Hub fetched it without the key and silently got nothing — the live metrics on the Server tab are working again.`,
      ru: `### ⚡ Тест скорости стал честным

Старый тест занимал пару секунд и ничего не доказывал. Теперь:

- **Длительность на выбор** — 30 с, 2 мин (по умолчанию) или 5 мин под непрерывной нагрузкой.
- **Наблюдение за GPU** — температура, пиковая мощность и троттлинг, опрос каждые 2 секунды.
- **Живой прогресс** и кнопка «Остановить» — частичные результаты сохраняются.
- **Честные цифры** — разнородная длинная нагрузка, как в реальном чате.

### Исправлено: живые метрики с движком 0.8.0

Движок 0.8.0 закрыл \`/metrics\` за API-ключом. Hub запрашивал его без ключа и молча получал пустоту — живые метрики на вкладке «Сервер» снова работают.`,
      es: `### ⚡ La prueba de rendimiento ya es una prueba de resistencia

La prueba anterior duraba un par de segundos y no demostraba nada. Ahora:

- **Elige la duración** — 30 s, 2 min (predeterminado) o 5 min bajo carga continua.
- **Vigilancia de la GPU** — temperatura, potencia máxima y throttling, muestreados cada 2 segundos.
- **Progreso en vivo** con botón Detener — si la terminas antes, se conservan los parciales.
- **Cifras honestas** — una carga larga y variada, como en una conversación real.

### Corregido: métricas en vivo con el motor 0.8.0

El motor 0.8.0 empezó a proteger \`/metrics\` con la clave de API. El Hub la pedía sin la clave y no recibía nada — las métricas en vivo de la pestaña Servidor vuelven a funcionar.`,
      zh: `### ⚡ 基准测试现在是真正的耐力测试

旧测试几秒钟就跑完，说明不了任何问题。现在：

- **自选时长**——30 秒、2 分钟（默认）或 5 分钟持续负载。
- **GPU 监控**——每 2 秒采样温度、峰值功耗和降频情况。
- **实时进度**与「停止」按钮——提前结束时会保留部分结果。
- **诚实的数字**——多样化的长文本负载，接近真实对话。

### 修复：引擎 0.8.0 的实时指标

引擎 0.8.0 开始用 API 密钥保护 \`/metrics\`。Hub 之前不带密钥请求，默默拿不到数据——「服务器」标签页的实时指标已恢复正常。`,
    },
  },
];

/** Localized notes for an exact app version; English fallback, null when there is no entry. */
export function findChangelog(version: string, lang: Lang): string | null {
  const entry = CHANGELOG.find((e) => e.version === version);
  if (!entry) return null;
  return entry.notes[lang] ?? entry.notes.en;
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Entries in the (from, to] version range, newest first. */
function entriesBetween(from: string, to: string): ChangelogEntry[] {
  return CHANGELOG.filter((e) => compareSemver(from, e.version) < 0 && compareSemver(e.version, to) <= 0).sort(
    (a, b) => compareSemver(b.version, a.version),
  );
}

function notesOf(e: ChangelogEntry, lang: Lang): string {
  return e.notes[lang] ?? e.notes.en;
}

/**
 * Notes for the (from, to] range, newest first, each block under a "## v…"
 * header. A single-version range returns the bare entry (what the modal showed
 * before); an empty range returns null so the caller can fall back.
 */
export function changelogBetween(from: string, to: string, lang: Lang): string | null {
  const entries = entriesBetween(from, to);
  if (!entries.length) return null;
  if (entries.length === 1) return notesOf(entries[0], lang);
  return entries.map((e) => `## v${e.version}\n\n${notesOf(e, lang)}`).join('\n\n');
}

/**
 * What the update modal shows: the cumulative range when the user skipped
 * versions between the last seen one and the running one, the bare entry
 * otherwise (fresh install included — no "seen" version yet).
 */
export function whatsNewMarkdown(appVersion: string, lastSeen: string, lang: Lang): string | null {
  if (!lastSeen || compareSemver(lastSeen, appVersion) >= 0) return findChangelog(appVersion, lang);
  return changelogBetween(lastSeen, appVersion, lang) ?? findChangelog(appVersion, lang);
}

/** Every bundled release, newest first, as one markdown blob for the in-app viewer. */
export function allChangelogMarkdown(lang: Lang): string {
  return [...CHANGELOG]
    .sort((a, b) => compareSemver(b.version, a.version))
    .map((e) => `## v${e.version}\n\n${notesOf(e, lang)}`)
    .join('\n\n');
}