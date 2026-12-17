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