import fs from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
const pdf=await getDocument({data:new Uint8Array(await fs.readFile('research/nova-simbox-manual.pdf')),useSystemFonts:true}).promise;
for(const n of [24,25,30,36]){const page=await pdf.getPage(n),viewport=page.getViewport({scale:1.8}),canvas=createCanvas(viewport.width,viewport.height);await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;await fs.writeFile(`research/nova-manual-${n}.png`,canvas.toBuffer('image/png'));}
