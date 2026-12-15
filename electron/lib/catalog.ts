export interface CatalogPack {
  file: string;
  size: number; // bytes, -1 if unknown
  label?: string; // short human label, e.g. "NVFP4 · 32 GB"
  recommended?: boolean;
}

export interface CatalogModel {
  id: string;
  name: string;
  repo: string; // Hugging Face repo, empty = manual conversion only
  hfUrl: string;
  docsUrl: string;
  context: string; // human context size
  vision: boolean;
  video: boolean;
  moe: boolean;
  description: string;
  packs: CatalogPack[]; // curated list; refreshed from HF API at runtime
  manualNote?: string;
}

export const CATALOG: CatalogModel[] = [
  {
    id: 'qwen4-35b-a3b',
    name: 'Qwen4-35B-A3B',
    repo: 'jesdga/Qwen4-35B-A3B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md',
    context: '1M',
    vision: true,
    video: true,
    moe: true,
    description:
      'Флагманская MoE-модель Basalt: 35B параметров, ~3B активных. Отлично работает даже на картах 12–16 GB — эксперты, которые не влезли в VRAM, уходят в оперативку. Лучший выбор для большинства пользователей.',
    packs: [
      { file: 'Qwen4-35B-A3B-NVFP4.basalt', size: 34384266513, label: 'NVFP4 · 32 GB', recommended: true },
      { file: 'Qwen4-35B-A3B-MXFP8.basalt', size: 61871688510, label: 'MXFP8 · 58 GB' },
    ],
  },
  {
    id: 'qwen38-27b',
    name: 'Qwen3.8-27B',
    repo: 'jesdga/Qwen3.8-27B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.8-27B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-27b.md',
    context: '262K',
    vision: true,
    video: true,
    moe: false,
    description:
      'Плотная модель на 27B — сильна в рассуждениях и коде. NVFP4-упаковка QUASAR всего ~20 GB, влезает в 24 GB VRAM целиком.',
    packs: [{ file: 'Qwen3.8-27B-QUASAR-NVFP4.basalt', size: 21149505930, label: 'NVFP4 (QUASAR) · 20 GB', recommended: true }],
  },
  {
    id: 'qwen36-35b-a3b',
    name: 'Qwen3.6-35B-A3B',
    repo: 'jesdga/Qwen3.6-35B-A3B-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.6-35B-A3B-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen36-35b-a3b.md',
    context: '262K',
    vision: true,
    video: false,
    moe: true,
    description: 'MoE-модель предыдущего поколения Qwen4. Компактная упаковка ~21 GB.',
    packs: [{ file: 'Qwen3.6-35B-A3B-NVFP4.basalt', size: 22642604981, label: 'NVFP4 · 21 GB', recommended: true }],
  },
  {
    id: 'inkling2-mini',
    name: 'Inkling 2 Mini',
    repo: 'jesdga/Inkling-2-Mini-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Inkling-2-Mini-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/inkling2.md',
    context: '1M',
    vision: true,
    video: false,
    moe: false,
    description: 'Лёгкая модель от Thinking Machines Lab — быстрая и экономичная, ~18 GB.',
    packs: [{ file: 'Inkling-2-Mini-NVFP4-MX8.basalt', size: 19606374189, label: 'NVFP4-MX8 · 18 GB', recommended: true }],
  },
  {
    id: 'gemma4',
    name: 'Gemma 4',
    repo: 'jesdga/Gemma-4-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Gemma-4-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/gemma4.md',
    context: '262K',
    vision: true,
    video: false,
    moe: false,
    description: 'Семейство Gemma от Google: 12B, 26B-A4B и 31B. Отличная множественность языков.',
    packs: [
      { file: 'Gemma-4-12B-it-F8.basalt', size: 14386134288, label: '12B · F8 · 13 GB', recommended: true },
      { file: 'Gemma-4-26B-A4B-it-NVFP4-F8.basalt', size: 18425226881, label: '26B-A4B · NVFP4 · 17 GB' },
      { file: 'Gemma-4-31B-it-NVFP4-F8.basalt', size: 26128119876, label: '31B · NVFP4 · 24 GB' },
    ],
  },
  {
    id: 'qwen38-flash-next',
    name: 'Qwen3.8-Flash-Next',
    repo: 'jesdga/Qwen3.8-Flash-Next-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-flash-next.md',
    context: '262K (больше с YaRN)',
    vision: true,
    video: true,
    moe: true,
    description:
      'Большая MoE-модель с драфтером MTP. Упаковки от 66 GB и больше — нужна много памяти (VRAM + RAM).',
    packs: [
      { file: 'Qwen3.8-FN-UD-IQ1_S.basalt', size: 70405386113, label: 'UD-IQ1_S · 66 GB', recommended: true },
      { file: 'Qwen3.8-FN-NVFP4-DQ6_K.basalt', size: 131681979197, label: 'NVFP4-DQ6_K · 123 GB' },
      { file: 'Qwen3.8-FN-Q8_0.basalt', size: 192197543485, label: 'Q8_0 · 179 GB' },
    ],
  },
  {
    id: 'deepseek-v41-flash',
    name: 'DeepSeek-V4.1-Flash',
    repo: 'jesdga/DeepSeek-V4.1-Flash-1017-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/DeepSeek-V4.1-Flash-1017-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/deepseek41.md',
    context: '1M',
    vision: true,
    video: false,
    moe: true,
    description: 'Огромная MoE-модель DeepSeek. Требуется много памяти: упаковки от 242 GB.',
    packs: [
      { file: 'DeepSeek-V4.1-Flash-1017-UD-IQ1_M.basalt', size: 259973824987, label: 'UD-IQ1_M · 242 GB', recommended: true },
      { file: 'DeepSeek-V4.1-Flash-1017-NVFP4.basalt', size: 428417220228, label: 'NVFP4 · 399 GB' },
    ],
  },
  {
    id: 'hy4-flash',
    name: 'Hy4-flash',
    repo: 'jesdga/Hy4-flash-Basalt',
    hfUrl: 'https://huggingface.co/jesdga/Hy4-flash-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/hy4-flash.md',
    context: '1M',
    vision: true,
    video: false,
    moe: false,
    description: 'Гибридная модель от Tencent, ~148 GB упаковка.',
    packs: [{ file: 'Hy4-flash-NVFP4.basalt', size: 158746168309, label: 'NVFP4 · 148 GB', recommended: true }],
  },
  {
    id: 'ernie55-flash',
    name: 'ERNIE-5.5-Flash',
    repo: 'florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    hfUrl: 'https://huggingface.co/florian862-art/ERNIE-5.5-Flash-Preview-Basalt',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/ernie55.md',
    context: '1M',
    vision: false,
    video: false,
    moe: false,
    description: 'Модель Baidu, сильна в китайском языке. Упаковка ~155 GB.',
    packs: [{ file: 'ERNIE-5.5-Flash-Preview-MXFP4.basalt', size: 166719235602, label: 'MXFP4 · 155 GB', recommended: true }],
  },
  {
    id: 'glm-53-flash',
    name: 'GLM-5.3-Flash',
    repo: '',
    hfUrl: 'https://huggingface.co/unsloth',
    docsUrl: 'https://github.com/jesdga95/basalt/blob/main/docs/models/glm-5-3-flash.md',
    context: 'свой у упаковки',
    vision: false,
    video: false,
    moe: false,
    description: 'Поддерживается через конвертацию из GGUF-файлов Unsloth — см. документацию Basalt.',
    packs: [],
    manualNote:
      'Эта модель не скачивается одним файлом: её нужно сконвертировать из GGUF по инструкции в документации Basalt.',
  },
];
