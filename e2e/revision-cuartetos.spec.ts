import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';

test('Revisión editorial temporal de la guía de cuartetos', async ({page,request})=>{
  const path = '/blog/cuartetos-de-cuerda-beethoven/';
  await page.setViewportSize({width:390,height:844});
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  const article = page.locator('article.article');
  const body = article.locator('.article-prose');
  await expect(article.locator('h1')).toBeVisible();
  await expect(body.locator('h2')).toHaveCount(3);
  await expect(body.locator('a[href^="/eventos/"]')).toHaveCount(7);
  const urls = await body.locator('a[href^="/"]').evaluateAll(links=>[...new Set(links.map(a=>a.getAttribute('href')!))]);
  for (const url of urls) expect((await request.get(url)).status(),url).toBe(200);
  expect((await request.get('/blog/')).ok()).toBe(true);
  expect(readFileSync('dist/blog/index.html','utf8')).toContain(path);
  expect(readdirSync('dist').filter(name=>name.startsWith('sitemap')&&name.endsWith('.xml')).some(name=>readFileSync('dist/'+name,'utf8').includes(path))).toBe(true);
  const figures=article.locator('figure img');
  await expect(figures).toHaveCount(2);
  for(const image of await figures.all()){
    await image.scrollIntoViewIfNeeded();
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('alt',/.+/);
    await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  for(const width of [320,390,860,1024,1280,1440]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    const metrics = await article.evaluate(el=>({
      viewport:document.documentElement.clientWidth,
      scroll:document.documentElement.scrollWidth,
      overflow:[...el.querySelectorAll('h1, .article-dek, .article-prose, .article-prose p, .article-prose li, figure, figcaption, h2')].filter(e=>e.clientWidth>0 && e.scrollWidth>e.clientWidth+1).map(e=>e.tagName),
      prose:el.querySelector('.article-prose')?.clientWidth,
    }));
    console.log('Cuartetos',JSON.stringify(metrics));
    expect(metrics.viewport).toEqual(metrics.scroll);
    expect(metrics.overflow).toEqual([]);
  }
});
