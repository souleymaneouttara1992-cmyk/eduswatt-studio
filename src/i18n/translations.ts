import { AppLanguage, NavSection } from '../types/studio';

export interface Translations {
  brandName: string;
  slogan: string;
  menuFile: string;
  menuPreferences: string;
  menuHelp: string;
  quickImport: string;
  nav: Record<NavSection, string>;
  dashboard: {
    heroSubtitle: string;
    offlineBadge: string;
    accessModule: string;
    recentFiles: string;
    seeAll: string;
    noRecentFiles: string;
    activeProcessing: string;
    noActiveTask: string;
    dropHint: string;
    stopTask: string;
    systemReady: string;
    systemAttention: string;
    offlineReadyDesc: string;
    needHelp: string;
    openDocs: string;
    developedIn: string;
    tempStorage: string;
    completedOps: string;
    modules: {
      imageDesc: string;
      videoDesc: string;
      audioDesc: string;
      transcriptionDesc: string;
      converterDesc: string;
      batchDesc: string;
    };
  };
  common: {
    dropZoneTitle: string;
    dropZoneSubtitle: string;
    browseFiles: string;
    importing: string;
    importedFiles: string;
    clearList: string;
    parameters: string;
    preview: string;
    process: string;
    processing: string;
    cancel: string;
    result: string;
    download: string;
    saveToOutput: string;
    noFileSelected: string;
    errorOccurred: string;
    before: string;
    after: string;
    size: string;
    duration: string;
    format: string;
    quality: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, Translations> = {
  fr: {
    brandName: 'EduSwatt Studio',
    slogan: 'Apprenons Comprenons Réussirons',
    menuFile: 'Fichier',
    menuPreferences: 'Préférences',
    menuHelp: 'Aide',
    quickImport: 'Importer des fichiers',
    nav: {
      home: 'Accueil',
      image: 'Image Studio',
      video: 'Video Studio',
      audio: 'Audio Studio',
      transcription: 'Transcription',
      converter: 'Convertisseur',
      batch: 'Traitement par lots',
      history: 'Historique',
      settings: 'Paramètres',
      about: 'À propos',
    },
    dashboard: {
      heroSubtitle: 'Votre studio multimédia intelligent, rapide et autonome',
      offlineBadge: '100 % hors connexion après installation',
      accessModule: 'Accéder',
      recentFiles: 'Fichiers récents',
      seeAll: 'Voir tout',
      noRecentFiles: 'Aucun traitement enregistré pour le moment. Importez un média pour commencer.',
      activeProcessing: 'Traitement en cours',
      noActiveTask: 'Aucune opération active — les moteurs locaux sont prêts.',
      dropHint: 'Glissez un fichier dans n’importe quel studio pour lancer un traitement local.',
      stopTask: 'Arrêter',
      systemReady: 'Système prêt',
      systemAttention: 'Vérification requise',
      offlineReadyDesc: 'Toutes les fonctions annoncées sont disponibles localement sans Internet.',
      needHelp: 'Besoin d’aide ?',
      openDocs: 'Consulter la documentation',
      developedIn: 'Développé au Burkina Faso',
      tempStorage: 'Stockage temporaire',
      completedOps: 'Opérations terminées',
      modules: {
        imageDesc: 'Modifier, convertir, compresser et extraire le texte (OCR)',
        videoDesc: 'Convertir, compresser, découper, fusionner et extraire l’audio',
        audioDesc: 'Convertir, normaliser, réduire le bruit et fusionner vos pistes',
        transcriptionDesc: 'Convertir localement la parole audio et vidéo en texte',
        converterDesc: 'Convertir PDF, images et documents avec OCR local',
        batchDesc: 'Traiter plusieurs fichiers simultanément en file contrôlée',
      },
    },
    common: {
      dropZoneTitle: 'Glissez-déposez vos fichiers ici',
      dropZoneSubtitle: 'ou cliquez pour parcourir depuis votre ordinateur (Ctrl+O)',
      browseFiles: 'Parcourir',
      importing: 'Importation locale en cours...',
      importedFiles: 'Fichiers importés',
      clearList: 'Vider la liste',
      parameters: 'Paramètres de traitement',
      preview: 'Prévisualisation',
      process: 'Lancer le traitement',
      processing: 'Traitement en cours...',
      cancel: 'Arrêter',
      result: 'Résultat',
      download: 'Télécharger le résultat',
      saveToOutput: 'Enregistré dans le dossier de sortie',
      noFileSelected: 'Importez et sélectionnez un fichier pour commencer.',
      errorOccurred: 'Une erreur est survenue',
      before: 'Avant',
      after: 'Après',
      size: 'Taille',
      duration: 'Durée',
      format: 'Format',
      quality: 'Qualité',
    },
  },
  en: {
    brandName: 'EduSwatt Studio',
    slogan: 'Apprenons Comprenons Réussirons',
    menuFile: 'File',
    menuPreferences: 'Preferences',
    menuHelp: 'Help',
    quickImport: 'Import files',
    nav: {
      home: 'Home',
      image: 'Image Studio',
      video: 'Video Studio',
      audio: 'Audio Studio',
      transcription: 'Transcription',
      converter: 'Converter',
      batch: 'Batch Processing',
      history: 'History',
      settings: 'Settings',
      about: 'About',
    },
    dashboard: {
      heroSubtitle: 'Your intelligent, fast, and self-contained multimedia studio',
      offlineBadge: '100% offline after installation',
      accessModule: 'Open',
      recentFiles: 'Recent files',
      seeAll: 'View all',
      noRecentFiles: 'No processed files recorded yet. Import media to get started.',
      activeProcessing: 'Active processing',
      noActiveTask: 'No active job — local engines are standing by.',
      dropHint: 'Drop a file into any studio module to run local processing.',
      stopTask: 'Stop',
      systemReady: 'System ready',
      systemAttention: 'Check required',
      offlineReadyDesc: 'All core features run locally without an internet connection.',
      needHelp: 'Need help?',
      openDocs: 'Open documentation',
      developedIn: 'Developed in Burkina Faso',
      tempStorage: 'Temporary storage',
      completedOps: 'Completed operations',
      modules: {
        imageDesc: 'Edit, convert, compress, and extract text via local OCR',
        videoDesc: 'Convert, compress, trim, merge, and extract audio tracks',
        audioDesc: 'Convert, normalize, reduce noise, and merge audio tracks',
        transcriptionDesc: 'Transcribe speech from audio and video locally',
        converterDesc: 'Convert PDFs, images, and documents with local OCR',
        batchDesc: 'Process multiple files in a resource-controlled queue',
      },
    },
    common: {
      dropZoneTitle: 'Drag and drop your files here',
      dropZoneSubtitle: 'or click to browse from your computer (Ctrl+O)',
      browseFiles: 'Browse',
      importing: 'Importing locally...',
      importedFiles: 'Imported files',
      clearList: 'Clear list',
      parameters: 'Processing parameters',
      preview: 'Preview',
      process: 'Start processing',
      processing: 'Processing...',
      cancel: 'Stop',
      result: 'Result',
      download: 'Download result',
      saveToOutput: 'Saved to output folder',
      noFileSelected: 'Import and select a file to begin.',
      errorOccurred: 'An error occurred',
      before: 'Before',
      after: 'After',
      size: 'Size',
      duration: 'Duration',
      format: 'Format',
      quality: 'Quality',
    },
  },
  ar: {
    brandName: 'EduSwatt Studio',
    slogan: 'Apprenons Comprenons Réussirons',
    menuFile: 'ملف',
    menuPreferences: 'التفضيلات',
    menuHelp: 'مساعدة',
    quickImport: 'استيراد ملفات',
    nav: {
      home: 'الرئيسية',
      image: 'استوديو الصور',
      video: 'استوديو الفيديو',
      audio: 'استوديو الصوت',
      transcription: 'التفريغ الصوتي',
      converter: 'المحول الشامل',
      batch: 'المعالجة الدفعية',
      history: 'السجل',
      settings: 'الإعدادات',
      about: 'حول البرنامج',
    },
    dashboard: {
      heroSubtitle: 'استوديو الوسائط المتعددة الذكي والسريع والمستقل تماماً',
      offlineBadge: 'يعمل 100٪ دون اتصال بالإنترنت بعد التثبيت',
      accessModule: 'فتح',
      recentFiles: 'الملفات الحديثة',
      seeAll: 'عرض الكل',
      noRecentFiles: 'لا توجد عمليات مسجلة بعد. استورد ملفاً للبدء.',
      activeProcessing: 'المعالجة الجارية',
      noActiveTask: 'لا توجد مهام نشطة — المحركات المحلية جاهزة.',
      dropHint: 'اسحب أي ملف إلى أي استوديو لبدء المعالجة محلياً.',
      stopTask: 'إيقاف',
      systemReady: 'النظام جاهز',
      systemAttention: 'يلزم الفحص',
      offlineReadyDesc: 'جميع الميزات تعمل محلياً على جهازك دون اتصال بالإنترنت.',
      needHelp: 'تحتاج مساعدة؟',
      openDocs: 'عرض التوثيق',
      developedIn: 'طُوّر في بوركينا فاسو',
      tempStorage: 'المساحة المؤقتة',
      completedOps: 'العمليات المكتملة',
      modules: {
        imageDesc: 'تعديل الصور وتحويلها وضغطها واستخراج النصوص محلياً',
        videoDesc: 'تحويل الفيديو وضغطه وقصه ودمجه واستخراج الصوت',
        audioDesc: 'تحويل الصوت وموازنة المستوى وتقليل الضوضاء والدمج',
        transcriptionDesc: 'تحويل الكلام في الصوت والفيديو إلى نص محلياً',
        converterDesc: 'تحويل ملفات PDF والصور والمستندات مع OCR محلي',
        batchDesc: 'معالجة عدة ملفات في طابور منظم يراعي الموارد',
      },
    },
    common: {
      dropZoneTitle: 'اسحب الملفات وأفلتها هنا',
      dropZoneSubtitle: 'أو انقر للاستعراض من جهازك (Ctrl+O)',
      browseFiles: 'استعراض',
      importing: 'جارٍ الاستيراد محلياً...',
      importedFiles: 'الملفات المستوردة',
      clearList: 'مسح القائمة',
      parameters: 'إعدادات المعالجة',
      preview: 'معاينة',
      process: 'بدء المعالجة',
      processing: 'جارٍ المعالجة...',
      cancel: 'إيقاف',
      result: 'النتيجة',
      download: 'تنزيل النتيجة',
      saveToOutput: 'تم الحفظ في مجلد الإخراج',
      noFileSelected: 'قم باستيراد ملف وتحديده للبدء.',
      errorOccurred: 'حدث خطأ',
      before: 'قبل',
      after: 'بعد',
      size: 'الحجم',
      duration: 'المدة',
      format: 'الصيغة',
      quality: 'الجودة',
    },
  },
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
