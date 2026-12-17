import { useState } from 'react';
import { CheckCircle2, Download, Search, Trash2, XCircle } from 'lucide-react';
import { formatBytes, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { HistoryRecord } from '../types/studio';

interface HistoryViewProps {
  t: Translations;
  items: HistoryRecord[];
  onRefresh: () => void;
}

export function HistoryView({ t, items, onRefresh }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');

  const filtered = items.filter((item) => {
    if (moduleFilter !== 'all' && item.module !== moduleFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.sourceName.toLowerCase().includes(q) ||
      item.operationType.toLowerCase().includes(q) ||
      item.outputFilename.toLowerCase().includes(q) ||
      item.targetFormat.toLowerCase().includes(q)
    );
  });

  const handleDelete = async (id: string) => {
    await studioApi.deleteHistory(id);
    onRefresh();
  };

  const handleClearAll = async () => {
    await studioApi.clearHistory();
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.history} local
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Journal SQLite local des opérations effectuées (les fichiers sources originaux ne sont jamais supprimés)
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => void handleClearAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Vider l’historique</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un fichier, format ou opération..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs focus:border-[#0E7AFE] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {[
            { id: 'all', label: 'Tous' },
            { id: 'image', label: 'Images' },
            { id: 'video', label: 'Vidéos' },
            { id: 'audio', label: 'Audio' },
            { id: 'transcription', label: 'Transcription' },
            { id: 'converter', label: 'Convertisseur' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModuleFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                moduleFilter === tab.id
                  ? 'bg-[#0E7AFE] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucune opération correspondante trouvée dans l’historique local.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="px-4 py-3 font-semibold">Fichier source</th>
                  <th className="px-4 py-3 font-semibold">Traitement</th>
                  <th className="px-4 py-3 font-semibold">Formats</th>
                  <th className="px-4 py-3 font-semibold">Résultat</th>
                  <th className="px-4 py-3 text-end font-semibold">Taille</th>
                  <th className="px-4 py-3 text-end font-semibold">Durée</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-end font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="max-w-[180px] truncate px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.sourceName}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {row.operationType}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] uppercase text-slate-600 dark:text-slate-400">
                      {row.sourceFormat} → {row.targetFormat}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          row.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {row.status === 'success' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{row.resultSummary}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBytes(row.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums text-slate-500">
                      {(row.durationMs / 1000).toFixed(1)} s
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-500">
                      {new Date(row.createdAt).toLocaleString('fr-FR')}
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        {row.status === 'success' && row.outputUrl && (
                          <a
                            href={`${row.outputUrl}?download=1`}
                            download={row.outputFilename}
                            title="Télécharger le fichier exporté"
                            className="rounded border border-slate-200 p-1.5 text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(row.id)}
                          title="Supprimer de l'historique"
                          className="rounded border border-slate-200 p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
