/**
 * Serve o frontend e publica imagem + JSON no Kubo.
 * Nao fala com a blockchain e nao le chave privada.
 */
const path = require('path');
const express = require('express');
const multer = require('multer');
const dotenv = require('dotenv');
const { detectImageType, MAX_IMAGE_BYTES } = require('./server/image');
const { addAndPin, checkApi } = require('./server/ipfs');

dotenv.config({ path: path.join(__dirname, '.env') });

const PORT = Number(process.env.PORT || 3000);
const IPFS_API_URL = process.env.IPFS_API_URL || 'http://127.0.0.1:5001';
const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
});

const app = express();

app.use((req, res, next) => {
  if (req.path === '/config.js' || req.path === '/app.js') {
    res.set('Cache-Control', 'no-store');
  }
  next();
});

// ethers v6 vem do node_modules (o vendor/ethers.umd.min.js antigo é v5 e não é mais usado)
app.get('/vendor/ethers6.umd.min.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'));
});

app.use(express.static(path.join(__dirname, 'frontend')));

app.get('/api/health', async (req, res) => {
  try {
    await checkApi(IPFS_API_URL);
    res.json({ ok: true, apiUrl: IPFS_API_URL });
  } catch (error) {
    res.status(503).json({ ok: false, error: error.message });
  }
});

function textError(value, label, maxLength) {
  if (typeof value !== 'string' || value.trim() === '') {
    return `${label} não pode ficar vazio.`;
  }
  if (value.trim().length > maxLength) {
    return `${label} excede o limite de ${maxLength} caracteres.`;
  }
  return '';
}

// Publica a imagem do tipo de ingresso e o JSON de metadados; devolve o ipfs:// do JSON
// (é esse valor que o produtor passa ao addTicketType).
app.post('/api/prepare', (req, res) => {
  upload.single('image')(req, res, async (error) => {
    if (error && error.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'A imagem excede o limite de 5 MB.' });
      return;
    }
    if (error) {
      res.status(400).json({ error: 'Não foi possível ler a imagem enviada.' });
      return;
    }

    try {
      const nameError = textError(req.body.name, 'O nome', MAX_NAME_LENGTH);
      if (nameError) {
        res.status(400).json({ error: nameError });
        return;
      }
      const descriptionError = textError(req.body.description, 'A descrição', MAX_DESCRIPTION_LENGTH);
      if (descriptionError) {
        res.status(400).json({ error: descriptionError });
        return;
      }
      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: 'Selecione uma imagem PNG ou JPEG.' });
        return;
      }
      if (req.file.buffer.length > MAX_IMAGE_BYTES) {
        res.status(400).json({ error: 'A imagem excede o limite de 5 MB.' });
        return;
      }

      const imageType = detectImageType(req.file.buffer);
      if (!imageType) {
        res.status(400).json({ error: 'A imagem deve ser PNG ou JPEG. O formato é verificado pelo conteúdo do arquivo.' });
        return;
      }

      const imageCid = await addAndPin(
        IPFS_API_URL,
        req.file.buffer,
        `image.${imageType.extension}`
      );

      const metadata = {
        name: req.body.name.trim(),
        description: req.body.description.trim(),
        image: `ipfs://${imageCid}`,
      };
      const metadataBytes = Buffer.from(`${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
      const metadataCid = await addAndPin(IPFS_API_URL, metadataBytes, 'metadata.json');

      console.log('Imagem pinada:', imageCid);
      console.log('Metadados pinados:', metadataCid);

      res.json({
        imageCid,
        metadataCid,
        imageUri: `ipfs://${imageCid}`,
        metadataUri: `ipfs://${metadataCid}`,
        metadata,
      });
    } catch (publishError) {
      const status = publishError.statusCode || 502;
      console.error(publishError);
      res.status(status).json({ error: publishError.message || 'Falha no IPFS.' });
    }
  });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Aplicação em http://127.0.0.1:${PORT}`);
  console.log(`API do Kubo: ${IPFS_API_URL}`);
});
