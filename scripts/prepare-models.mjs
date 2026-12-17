import path from 'path';
import { pipeline, env } from '@huggingface/transformers';

async function prepareModels() {
  const modelsRoot = path.resolve(process.cwd(), 'models');

  env.allowLocalModels = true;
  env.allowRemoteModels = true;

  env.cacheDir = path.join(modelsRoot, 'whisper');
  console.log('Préparation du modèle local Whisper Tiny...');
  await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', { dtype: 'q8' });

  env.cacheDir = path.join(modelsRoot, 'tts');
  console.log('Préparation du modèle local MMS-TTS Français...');
  await pipeline('text-to-speech', 'Xenova/mms-tts-fra', { dtype: 'q8' });

  console.log('Tous les modèles locaux sont prêts.');
}

prepareModels().catch((err) => {
  console.error('Erreur lors de la préparation des modèles:', err);
  process.exit(1);
});
