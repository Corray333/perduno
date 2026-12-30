import React from 'react';
import { X } from 'lucide-react';
import { PerudoDie } from './PerudoDie';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#151d1a] border border-[#e0a43b]/30 shadow-2xl p-6 sm:p-8 text-[#f4ede0]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#e0a43b]/15">
          <div>
            <h2 id="rules-modal-title" className="font-display text-2xl sm:text-3xl font-bold text-[#f8eedc]">
              Правила игры Перудо
            </h2>
            <p className="mt-1 text-sm text-[#b9c4bc]">
              Древняя перуанская игра на блеф, интуицию и хладнокровие
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#b9c4bc] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Закрыть правила"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 space-y-5 text-sm sm:text-[15px] leading-relaxed text-[#d9dfd9]">
          <section>
            <h3 className="font-display text-lg font-bold text-[#f2c15a]">
              1. Цель и начало раунда
            </h3>
            <p className="mt-1.5">
              За столом сидят 4 игрока — свободные места занимают боты. В начале у каждого по{' '}
              <strong className="text-white">5 кубиков</strong> под кожаным стаканчиком. Все
              одновременно бросают кубики и видят только свои. Побеждает последний игрок, у
              которого остался хотя бы один кубик.
            </p>
          </section>

          <section>
            <h3 className="font-display text-lg font-bold text-[#f2c15a]">
              2. Ставки и повышение
            </h3>
            <p className="mt-1.5">
              Игроки по очереди делают ставки о том, сколько всего кубиков определённой грани
              выпало <strong className="text-white">у всех за столом вместе</strong>. Следующий
              игрок должен либо повысить ставку, либо проверить её:
            </p>
            <ul className="mt-2 space-y-1.5 pl-4 list-disc text-[#c7d1ca]">
              <li>Увеличить грань при том же количестве (например, 4 четвёрки → 4 пятёрки).</li>
              <li>Увеличить количество с любой гранью 2–6 (например, 4 пятёрки → 5 двоек).</li>
            </ul>
          </section>

          <section className="flex items-start gap-4 rounded-xl bg-[#0f1714] border border-[#e0a43b]/20 p-4">
            <div className="shrink-0 pt-0.5">
              <PerudoDie face={1} size="md" highlighted />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-[#f2c15a]">
                3. Пако — джокеры (единицы)
              </h3>
              <p className="mt-1 text-sm text-[#cdd6cf]">
                В обычном раунде грань <strong className="text-white">1 (Пако)</strong> считается
                за любую другую грань. Начинать обычный раунд с Пако нельзя. Перейти на Пако можно,
                уменьшив количество вдвое с округлением вверх (5 четвёрок → 3 Пако). Вернуться с
                Пако на обычные грани — удвоить и прибавить 1 (3 Пако → 7 любых граней).
              </p>
            </div>
          </section>

          <section>
            <h3 className="font-display text-lg font-bold text-[#f2c15a]">
              4. «Не верю!» и «Точно!»
            </h3>
            <ul className="mt-1.5 space-y-2 pl-4 list-disc text-[#c7d1ca]">
              <li>
                <strong className="text-[#f0766e]">Не верю!</strong> — все стаканчики поднимаются.
                Если названных кубиков (с учётом Пако) действительно не меньше ставки — кубик
                теряет проверяющий. Если меньше — кубик теряет автор ставки.
              </li>
              <li>
                <strong className="text-[#5cd4b8]">Точно!</strong> — доступно, если за столом от 3
                игроков и у вас меньше 5 кубиков. Если на столе оказалось <em>ровно</em> столько
                кубиков, сколько в ставке — вы возвращаете +1 кубик! Иначе теряете один.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-display text-lg font-bold text-[#f2c15a]">
              5. Раунд Палафико
            </h3>
            <p className="mt-1.5">
              Когда игрок впервые остаётся с <strong className="text-white">1 кубиком</strong> (и
              в игре ещё больше двух человек), следующий раунд становится особым: Пако перестают
              быть джокерами, а игроки с 2+ кубиками могут повышать только количество, не меняя
              грань.
            </p>
          </section>
        </div>

        <div className="mt-7 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-[#e0a43b] text-[#1a1308] font-bold text-sm hover:bg-[#eab34e] transition-colors whitespace-nowrap shrink-0"
          >
            Понятно, к столу
          </button>
        </div>
      </div>
    </div>
  );
};
