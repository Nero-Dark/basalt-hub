/** Non-English languages a catalog string can be overridden for; English is
 *  the canonical value of the base field, these carry the translations. */
export type CatalogLang = 'ru' | 'es' | 'zh';
export type CatalogI18n = Partial<Record<CatalogLang, string>>;

export interface CatalogPack {
  file: string;
  size: number; // bytes, -1 if unknown
  label?: string; // short human label, e.g. "NVFP4 · 32 GB"
  recommended?: boolean;
}

/** KV cache formats the Basalt engine knows about; each model architecture
 *  accepts only some of them (engine docs: data/flags.toml `kv.doc`). */
export const KNOWN_KV_FORMATS = ['fp16', 'fp8', 'int8', 'nvfp4', 'k8v4', 'k8v5', 'f32'] as const;

/** The `--kv` formats one model architecture accepts, as the engine declares
 *  them. Absent on a catalog entry = the model takes no `--kv` flag (the
 *  engine skips it) or the list is unknown — the UI then offers a generic
 *  fallback set. */
export interface CatalogKvFormats {
  supported: string[];
  default?: string;
  experimental?: string[];
}

export interface CatalogModel {
  id: string;
  name: string;
  repo: string; // Hugging Face repo, empty = manual conversion only
  hfUrl: string;
  docsUrl: string;
  context: string; // human context size (English)
  contextI18n?: CatalogI18n;
  vision: boolean;
  video: boolean;
  moe: boolean;
  description: string; // English
  descriptionI18n?: CatalogI18n;
  packs: CatalogPack[]; // curated list; refreshed from HF API at runtime
  kvFormats?: CatalogKvFormats;
  manualNote?: string; // English
  manualNoteI18n?: CatalogI18n;
}

export const CATALOG: CatalogModel[] = [
  {
    id: 'qwen4-35b-a3b',
    kvFormats: { supported: ['fp16', 'int8', 'nvfp4', 'k8v4', 'k8v5'], default: 'fp16', experimental: ['k8v5'] },
    name: 'Qwen4-35B-A3B',
    repo: 'jesdga/Qwen4-35B-A3B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md',
    context: '1M',
    vision: true,
    video: true,
    moe: true,
    description:
      "Basalt's flagship MoE model: 35B parameters, ~3B active. Runs great even on 12–16 GB cards — experts that don't fit in VRAM move to system RAM. The best pick for most users.",
    descriptionI18n: {
      ru: 'Флагманская MoE-модель Basalt: 35B параметров, ~3B активных. Отлично работает даже на картах 12–16 GB — эксперты, которые не влезли в VRAM, уходят в оперативку. Лучший выбор для большинства пользователей.',
      es: 'El modelo MoE insignia de Basalt: 35B parámetros, ~3B activos. Funciona muy bien incluso con tarjetas de 12–16 GB: los expertos que no caben en la VRAM pasan a la RAM. La mejor opción para la mayoría.',
      zh: 'Basalt 旗舰 MoE 模型：35B 参数，约 3B 激活。即使在 12–16 GB 显卡上也表现出色——放不进显存的专家会自动进入内存。大多数用户的最佳选择。',
    },
    packs: [
      { file: 'Qwen4-35B-A3B-NVFP4.basalt', size: 34384266513, label: 'NVFP4 · 32 GB', recommended: true },
      { file: 'Qwen4-35B-A3B-MXFP8.basalt', size: 61871688510, label: 'MXFP8 · 58 GB' },
    ],
  },
  {
    id: 'qwen38-27b',
    kvFormats: { supported: ['fp16', 'int8', 'nvfp4', 'k8v5'], default: 'fp16', experimental: ['k8v5'] },
    name: 'Qwen3.8-27B',
    repo: 'jesdga/Qwen3.8-27B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.8-27B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-27b.md',
    context: '262K',
    vision: true,
    video: true,
    moe: false,
    description:
      'Dense 27B model — strong at reasoning and code. The QUASAR NVFP4 pack is only ~20 GB and fits entirely in 24 GB of VRAM.',
    descriptionI18n: {
      ru: 'Плотная модель на 27B — сильна в рассуждениях и коде. NVFP4-упаковка QUASAR всего ~20 GB, влезает в 24 GB VRAM целиком.',
      es: 'Modelo denso de 27B: fuerte en razonamiento y código. El paquete NVFP4 QUASAR ocupa ~20 GB y cabe entero en 24 GB de VRAM.',
      zh: '27B 稠密模型——推理和代码能力强。QUASAR NVFP4 包仅约 20 GB，可完整放入 24 GB 显存。',
    },
    packs: [{ file: 'Qwen3.8-27B-QUASAR-NVFP4.basalt', size: 21149505930, label: 'NVFP4 (QUASAR) · 20 GB', recommended: true }],
  },
  {
    id: 'qwen36-35b-a3b',
    kvFormats: { supported: ['fp16', 'int8', 'nvfp4', 'k8v5'], default: 'fp16', experimental: ['k8v5'] },
    name: 'Qwen3.6-35B-A3B',
    repo: 'jesdga/Qwen3.6-35B-A3B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.6-35B-A3B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen36-35b-a3b.md',
    context: '262K',
    vision: true,
    video: false,
    moe: true,
    description: 'Previous-generation Qwen4 MoE model. Compact ~21 GB pack.',
    descriptionI18n: {
      ru: 'MoE-модель предыдущего поколения Qwen4. Компактная упаковка ~21 GB.',
      es: 'Modelo MoE de la generación anterior de Qwen4. Paquete compacto de ~21 GB.',
      zh: '上一代 Qwen4 MoE 模型。约 21 GB 的紧凑安装包。',
    },
    packs: [{ file: 'Qwen3.6-35B-A3B-NVFP4.basalt', size: 22642604981, label: 'NVFP4 · 21 GB', recommended: true }],
  },
  {
    id: 'inkling2-mini',
    kvFormats: { supported: ['fp16', 'fp8', 'int8', 'nvfp4'], default: 'fp16' },
    name: 'Inkling 2 Mini',
    repo: 'jesdga/Inkling-2-Mini-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Inkling-2-Mini-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/inkling2.md',
    context: '1M',
    vision: true,
    video: false,
    moe: false,
    description: 'Lightweight model from Thinking Machines Lab — fast and efficient, ~18 GB.',
    descriptionI18n: {
      ru: 'Лёгкая модель от Thinking Machines Lab — быстрая и экономичная, ~18 GB.',
      es: 'Modelo ligero de Thinking Machines Lab: rápido y económico, ~18 GB.',
      zh: 'Thinking Machines Lab 的轻量模型——快速高效，约 18 GB。',
    },
    packs: [{ file: 'Inkling-2-Mini-NVFP4-MX8.basalt', size: 19606374189, label: 'NVFP4-MX8 · 18 GB', recommended: true }],
  },
  {
    id: 'gemma4',
    kvFormats: { supported: ['fp16', 'fp8'], default: 'fp16' },
    name: 'Gemma 4',
    repo: 'jesdga/Gemma-4-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Gemma-4-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/gemma4.md',
    context: '262K',
    vision: true,
    video: false,
    moe: false,
    description: "Google's Gemma family: 12B, 26B-A4B and 31B. Excellent at many languages.",
    descriptionI18n: {
      ru: 'Семейство Gemma от Google: 12B, 26B-A4B и 31B. Отличная множественность языков.',
      es: 'La familia Gemma de Google: 12B, 26B-A4B y 31B. Excelente en muchos idiomas.',
      zh: 'Google 的 Gemma 系列：12B、26B-A4B 和 31B。多语言能力出色。',
    },
    packs: [
      { file: 'Gemma-4-12B-it-F8.basalt', size: 14386134288, label: '12B · F8 · 13 GB', recommended: true },
      { file: 'Gemma-4-26B-A4B-it-NVFP4-F8.basalt', size: 18425226881, label: '26B-A4B · NVFP4 · 17 GB' },
      { file: 'Gemma-4-31B-it-NVFP4-F8.basalt', size: 26128119876, label: '31B · NVFP4 · 24 GB' },
    ],
  },
  {
    id: 'qwen38-flash-next',
    kvFormats: { supported: ['fp16', 'int8', 'nvfp4', 'k8v4', 'k8v5'], default: 'fp16', experimental: ['k8v5'] },
    name: 'Qwen3.8-Flash-Next',
    repo: 'jesdga/Qwen3.8-Flash-Next-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-flash-next.md',
    context: '262K (more with YaRN)',
    contextI18n: {
      ru: '262K (больше с YaRN)',
      es: '262K (más con YaRN)',
      zh: '262K（YaRN 下更大）',
    },
    vision: true,
    video: true,
    moe: true,
    description:
      'Large MoE model with an MTP drafter. Packs start at 66 GB — needs plenty of memory (VRAM + RAM).',
    descriptionI18n: {
      ru: 'Большая MoE-модель с драфтером MTP. Упаковки от 66 GB и больше — нужна много памяти (VRAM + RAM).',
      es: 'Gran modelo MoE con drafter MTP. Los paquetes empiezan en 66 GB: necesita mucha memoria (VRAM + RAM).',
      zh: '大型 MoE 模型，带 MTP 草稿器。安装包 66 GB 起——需要大量内存（显存 + RAM）。',
    },
    packs: [
      { file: 'Qwen3.8-FN-UD-IQ1_S.basalt', size: 70405386113, label: 'UD-IQ1_S · 66 GB', recommended: true },
      { file: 'Qwen3.8-FN-NVFP4-DQ6_K.basalt', size: 131681979197, label: 'NVFP4-DQ6_K · 123 GB' },
      { file: 'Qwen3.8-FN-Q8_0.basalt', size: 192197543485, label: 'Q8_0 · 179 GB' },
    ],
  },
  {
    id: 'deepseek-v41-flash',
    kvFormats: { supported: ['fp8', 'fp16'], default: 'fp8' },
    name: 'DeepSeek-V4.1-Flash',
    repo: 'jesdga/DeepSeek-V4.1-Flash-1017-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/DeepSeek-V4.1-Flash-1017-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/deepseek41.md',
    context: '1M',
    vision: true,
    video: false,
    moe: true,
    description: 'Huge DeepSeek MoE model. Needs lots of memory: packs start at 242 GB.',
    descriptionI18n: {
      ru: 'Огромная MoE-модель DeepSeek. Требуется много памяти: упаковки от 242 GB.',
      es: 'Enorme modelo MoE de DeepSeek. Requiere mucha memoria: paquetes desde 242 GB.',
      zh: '超大型 DeepSeek MoE 模型。需要大量内存：安装包 242 GB 起。',
    },
    packs: [
      { file: 'DeepSeek-V4.1-Flash-1017-UD-IQ1_M.basalt', size: 259973824987, label: 'UD-IQ1_M · 242 GB', recommended: true },
      { file: 'DeepSeek-V4.1-Flash-1017-NVFP4.basalt', size: 428417220228, label: 'NVFP4 · 399 GB' },
    ],
  },
  {
    id: 'hy4-flash',
    kvFormats: { supported: ['fp16', 'fp8', 'f32'], default: 'fp16' },
    name: 'Hy4-flash',
    repo: 'jesdga/Hy4-flash-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Hy4-flash-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/hy4-flash.md',
    context: '1M',
    vision: true,
    video: false,
    moe: false,
    description: 'Hybrid model from Tencent, ~148 GB pack.',
    descriptionI18n: {
      ru: 'Гибридная модель от Tencent, ~148 GB упаковка.',
      es: 'Modelo híbrido de Tencent, paquete de ~148 GB.',
      zh: '腾讯的混合模型，安装包约 148 GB。',
    },
    packs: [{ file: 'Hy4-flash-NVFP4.basalt', size: 158746168309, label: 'NVFP4 · 148 GB', recommended: true }],
  },
  {
    id: 'ernie55-flash',
    kvFormats: { supported: ['fp8', 'fp16'], default: 'fp8' },
    name: 'ERNIE-5.5-Flash',
    repo: 'florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    hfUrl: 'https://huggingface.co/florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/ernie55.md',
    context: '1M',
    vision: false,
    video: false,
    moe: false,
    description: 'Baidu model, strong in Chinese. ~155 GB pack.',
    descriptionI18n: {
      ru: 'Модель Baidu, сильна в китайском языке. Упаковка ~155 GB.',
      es: 'Modelo de Baidu, fuerte en chino. Paquete de ~155 GB.',
      zh: '百度模型，中文能力强。安装包约 155 GB。',
    },
    packs: [{ file: 'ERNIE-5.5-Flash-Preview-MXFP4.basalt', size: 166719235602, label: 'MXFP4 · 155 GB', recommended: true }],
  },
  {
    id: 'glm-53-flash',
    name: 'GLM-5.3-Flash',
    repo: '',
    hfUrl: 'https://huggingface.co/unsloth',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/glm-5-3-flash.md',
    context: 'per pack',
    contextI18n: {
      ru: 'свой у упаковки',
      es: 'según paquete',
      zh: '取决于安装包',
    },
    vision: false,
    video: false,
    moe: false,
    description: 'Supported via conversion from Unsloth GGUF files — see the Basalt docs.',
    descriptionI18n: {
      ru: 'Поддерживается через конвертацию из GGUF-файлов Unsloth — см. документацию Basalt.',
      es: 'Compatible mediante conversión desde archivos GGUF de Unsloth: consulta la documentación de Basalt.',
      zh: '支持从 Unsloth GGUF 文件转换——详见 Basalt 文档。',
    },
    packs: [],
    manualNote:
      'This model is not a single download: convert it from GGUF following the instructions in the Basalt docs.',
    manualNoteI18n: {
      ru: 'Эта модель не скачивается одним файлом: её нужно сконвертировать из GGUF по инструкции в документации Basalt.',
      es: 'Este modelo no se descarga en un solo archivo: conviértelo desde GGUF siguiendo las instrucciones de la documentación de Basalt.',
      zh: '此模型不是单个文件下载：需按 Basalt 文档说明从 GGUF 转换。',
    },
  },
];