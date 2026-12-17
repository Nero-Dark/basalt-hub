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