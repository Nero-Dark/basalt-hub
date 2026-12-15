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
  'server.noModels': [
    'No model selected. Open "Models" and enable one for the server.',
    'Не выбрана ни одна модель. Откройте «Модели» и включите нужную для сервера.',
  ],
  'server.loadingModel': ['Loading model…', 'Модель загружается…'],
  'server.exited': ['Process exited with code {0}', 'Процесс завершился с кодом {0}'],
  'chat.busy': ['Wait for the current response to finish', 'Дождитесь окончания текущего ответа'],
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
