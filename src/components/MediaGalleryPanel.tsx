import React, { useRef, useState } from 'react';
import { Camera, Columns2, Trash2, X } from 'lucide-react';
import { MediaItemWithUrl } from '../mediaStore';
import { formatDateRu } from '../reportGenerator';

interface MediaGalleryPanelProps {
  items: MediaItemWithUrl[];
  onUploadFile: (file: File, note: string) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

export const MediaGalleryPanel: React.FC<MediaGalleryPanelProps> = ({
  items,
  onUploadFile,
  onDeleteItem,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onUploadFile(file, note.trim());
    setNote('');
    e.target.value = '';
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const compareItems = compareIds
    .map((id) => items.find((i) => i.id === id))
    .filter((i): i is MediaItemWithUrl => Boolean(i));

  return (
    <section className="space-y-4 rounded-2xl border border-[#E0E7E4] bg-white p-4 dark:border-[#263530] dark:bg-[#17211E] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#16201C] dark:text-[#EBF2EF]">
            Фото и видео прогресса ({items.length})
          </h2>
          <p className="text-xs text-[#55625D] dark:text-[#9BAFA7]">
            Хранятся локально в IndexedDB на этом устройстве.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {compareIds.length === 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-3 text-xs font-semibold text-[#1F6F5C] dark:border-[#43B398]/40 dark:bg-[#43B398]/15 dark:text-[#43B398]"
            >
              <Columns2 className="h-3.5 w-3.5" />
              Сравнить 2
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F6F5C] px-3.5 text-xs font-semibold text-white hover:bg-[#185849] dark:bg-[#43B398] dark:text-[#0F1614]"
          >
            <Camera className="h-3.5 w-3.5" />
            Добавить фото / видео
          </button>
        </div>
      </div>

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Подпись к следующему файлу (например: осанка через 2 недели)"
        className="min-h-[40px] w-full rounded-xl border border-[#E0E7E4] bg-[#F8FAF9] px-3 text-xs text-[#16201C] placeholder:text-[#88948F] focus:border-[#1F6F5C] focus:bg-white focus:outline-none dark:border-[#263530] dark:bg-[#0F1614] dark:text-[#EBF2EF] dark:placeholder:text-[#667B73]"
      />

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#55625D] dark:text-[#9BAFA7]">
          Пока нет загруженных материалов. Добавьте фото или короткое видео
          техники, чтобы отслеживать прогресс визуально.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {items.map((item) => {
            const selectedForCompare = compareIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`overflow-hidden rounded-xl border bg-[#F8FAF9] dark:bg-[#0F1614] ${
                  selectedForCompare
                    ? 'border-[#1F6F5C] ring-2 ring-[#1F6F5C]/40 dark:border-[#43B398] dark:ring-[#43B398]/40'
                    : 'border-[#E0E7E4] dark:border-[#263530]'
                }`}
              >
                {item.kind === 'video' ? (
                  <video
                    src={item.url}
                    controls
                    preload="metadata"
                    className="aspect-square w-full object-cover"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleCompare(item.id)}
                    className="block w-full"
                    title="Нажмите, чтобы выбрать 2 фото для сравнения"
                  >
                    <img
                      src={item.url}
                      alt={item.note || item.fileName}
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                )}

                <div className="flex items-start justify-between gap-1 p-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] tabular-nums text-[#55625D] dark:text-[#9BAFA7]">
                      {formatDateRu(item.dateIso)}
                    </p>
                    {item.note && (
                      <p className="truncate text-xs text-[#16201C] dark:text-[#EBF2EF]">
                        {item.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteItem(item.id)}
                    aria-label="Удалить файл"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#55625D] hover:bg-[#B3261E]/10 hover:text-[#B3261E] dark:text-[#9BAFA7]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {compareOpen && compareItems.length === 2 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1614]/70 p-4 backdrop-blur-xs"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-white p-4 dark:bg-[#17211E] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#16201C] dark:text-[#EBF2EF]">
                Сравнение прогресса
              </h3>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#55625D] hover:bg-[#F4F7F6] dark:text-[#9BAFA7] dark:hover:bg-[#22302B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {compareItems.map((it) => (
                <figure key={it.id} className="space-y-1.5">
                  <img
                    src={it.url}
                    alt={it.note || it.fileName}
                    className="aspect-[4/3] w-full rounded-xl object-cover"
                  />
                  <figcaption className="text-xs text-[#55625D] dark:text-[#9BAFA7] tabular-nums">
                    {formatDateRu(it.dateIso)}
                    {it.note ? ` · ${it.note}` : ''}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
