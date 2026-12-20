// Vercel Git builds only publish these static assets. PHP stays in cPanel.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
const files = ['index.html', 'reader-stories.html', 'admin.html', 'google09056e54e101d09f.html', 'robots.txt', 'sitemap.xml'];
for (const entry of readdirSync('src',{recursive:true,withFileTypes:true})) {
    if (!entry.isFile()) continue;
    const file=join(entry.parentPath,entry.name);
    if (/\.(css|js|png|webp|ico|svg|webmanifest)$/i.test(file) || entry.name==='LICENSE.txt') files.push(file);
}
for (const file of files) {
    const dest=join('dist',file);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(file,dest);
}
console.log('Built',files.length,'public files');
