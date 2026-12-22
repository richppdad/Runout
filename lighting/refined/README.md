# Refined Walnut Shelves · R10.2

Обновление для Beta 1.6.3.6 на базе Beta 1.6.3.5 (`63aa26b`). В рабочей сцене с колонками Olive Speakers используются прежние слои Approved и Local lighting. В слое Refined Walnut к второму набору ламп добавлены четыре мягких источника. Композитор выбирает детали полок по индексам 12 и 21, а две части единой стены по мировой позиции. F12 показывает комнату целиком. У сцены остались исходные камера, экспозиция и пять упакованных текстур.

## Воспроизведение

Нужны Blender 3.6.23, Node с sharp 0.35.5 и утилита из `scripts/r102/blocks.c`, собранная с libjpeg. Входные материалы находятся в рабочем архиве проекта за пределами Git. Команды выполняются из корня репозитория. Укажите абсолютные пути в переменных окружения.

- `WORK` — новая рабочая папка для проходов и результата.
- `OLIVE` — исходная упакованная сцена Runout-Olive-Speakers.blend, SHA-256 `8426f4ff863bbbf1f4e5712ba55eeff05ad8e5e661bb92ffd3e0998fa3cb02c0`.
- `WALL` — Runout-Wall.blend из архива 1.5.2. Используется для восстановления раскладки старого атласа и проявки EXR.
- `WALL_ATLAS` — папка исходного прохода Wall с Dusk-0001.png и Dusk.jpg. Карта original.png из архива освещения пола содержит более старую поверхность стены и для этого прохода не подходит.
- `BLENDER` и `BLOCKS` — пути к исполняемым файлам Blender и утилиты для переноса JPEG-блоков.

```sh
set -eu
mkdir -p "$WORK"/origin "$WORK"/results "$WORK"/pass "$WORK"/ref
git show 63aa26b:public/environment/Runout-R10.2.glb > "$WORK/origin/base.glb"
cp "$OLIVE" "$WORK/origin/Room.blend"
new="$WORK/results/Runout-Refined-Walnut.blend"
run_blender() {
  scene=$1
  script=$2
  shift 2
  "$BLENDER" -b --gpu-backend opengl "$scene" --python-exit-code 1 -P "$script" -- "$@"
}
run_blender "$WORK/origin/Room.blend" lighting/refined/scene.py "$new"
run_blender "$WALL" lighting/refined/layout.py --dir "$WORK/pass"
cp "$WORK/pass/islands.json" "$WORK/ref/"
run_blender "$new" lighting/refined/bake.py --dir "$WORK/pass" --samples 56
run_blender "$WORK/origin/Room.blend" lighting/refined/bake.py --dir "$WORK/ref" --samples 40
for pass in pass ref; do
  run_blender "$WALL" scripts/r102/develop.py --dir "$WORK/$pass"
done
node lighting/refined/transfer.cjs "$WORK" "$WALL_ATLAS/Dusk-0001.png" "$BLOCKS"
```

При повторном запекании уже отредактированной сцены используйте её копию как `new`, пропустив создание сцены. Перенос проверяет 545 участков UV1, исходный JPEG стены и неизменность всех буферов GLB за исключением изображения Dusk. В маску входят 60 участков полок и только полные блоки внутри проёмов. Исходный материал стены сохраняется. Из двух проходов переносится низкочастотная разница освещения. Коэффициенты JPEG вне маски копируются без перекодирования.

## Проверка

Сначала сравните результат на одинаковых ракурсах, затем перенесите проверенный GLB из папки results в `public/environment/Runout-R10.2.glb`. Контрольные суммы окружения обновляются только после проверки отчёта `pass/verified.json`. Хеш геометрии, UV и второго атласа должен совпасть с версией 1.6.3.5.

```sh
npm test
npm run build
npm run offline -- "$WORK/results/Runout-Refined-Walnut.html"
npm run test:offline -- "$WORK/results/Runout-Refined-Walnut.html"
```

Задавайте отдельное имя автономного HTML, чтобы сохранить историческую сборку. Вне встроенного GLB и номера версии в заголовке HTML совпадает со сборкой Beta 1.6.3.5 побайтно. Для сравнения использованы три расстановки при размере 2048 × 1024. За пределами области полок все три пары снимков совпали.
