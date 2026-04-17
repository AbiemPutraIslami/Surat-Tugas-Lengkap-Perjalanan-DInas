import https from 'https';
import fs from 'fs';

https.get('https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Lambang_Kabupaten_Jember.png/500px-Lambang_Kabupaten_Jember.png', (res) => {
  const data: Buffer[] = [];
  res.on('data', (chunk) => {
    data.push(chunk);
  });
  res.on('end', () => {
    const buffer = Buffer.concat(data);
    const base64 = 'data:image/png;base64,' + buffer.toString('base64');
    fs.writeFileSync('src/lib/logo-jember.ts', `export const JEMBER_LOGO_BASE64 = '${base64}';`);
    console.log('Saved Jember logo!');
  });
});
