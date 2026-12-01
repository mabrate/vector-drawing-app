import {test,expect} from '@playwright/test';
test.use({launchOptions:{executablePath:'/usr/bin/google-chrome'},viewport:{width:1280,height:800}});
async function openDrawing(page,unit,artwork){
 await page.goto('/');await page.locator('#file-menu-button').click();await page.locator('#settings').click();await page.locator('#units').selectOption(unit);await page.locator('#snapping').uncheck();await page.locator('#settings-done').click();
 page.once('dialog',d=>d.accept());await page.locator('#file').setInputFiles({name:'box.svg',mimeType:'image/svg+xml',buffer:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${artwork}</svg>`)});
 await expect(page.locator('#status')).toContainText('SVG opened');await page.keyboard.press('Control+a');await page.locator('#dimensions-toggle').click();
}
for(const [unit,steps] of [['in',2],['mm',5],['px',20],['pt',15]])test(`duplicate can be nudged exactly back in ${unit}`,async({page})=>{
 await openDrawing(page,unit,'<path d="M100 100h100v100h-100z" fill="red"/>');
 const x=Number(await page.locator('#position-x').inputValue()),y=Number(await page.locator('#position-y').inputValue());
 await page.locator('#duplicate').click();expect(Number(await page.locator('#position-x').inputValue())).toBeGreaterThan(x);
 for(let i=0;i<steps;i++){await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');}
 expect(Number(await page.locator('#position-x').inputValue())).toBeCloseTo(x,3);expect(Number(await page.locator('#position-y').inputValue())).toBeCloseTo(y,3);
});

async function bounds(page){
 const values=await Promise.all(['position-x','position-y','dimension-width','dimension-height'].map(id=>page.locator(`#${id}`).inputValue()));
 return values.map(Number);
}

async function projectPoint(page,point){
 return page.locator('#canvas').evaluate(async(canvas,point)=>{
  const entry=performance.getEntriesByType('resource').find(entry=>entry.name.includes('/deps/paper.js'));
  const {default:paper}=await import(entry.name);
  const screen=paper.view.projectToView(new paper.Point(point)),rect=canvas.getBoundingClientRect();
  return {x:rect.left+screen.x,y:rect.top+screen.y};
 },point);
}

async function drag(page,from,to){
 const start=await projectPoint(page,from),end=await projectPoint(page,to);
 await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});await page.mouse.up();
}

test('duplicate repeats a dragged offset and resized proportions through successive copies',async({page})=>{
 await openDrawing(page,'px','<path d="M100 140h100v80h-100z" fill="red" stroke="black" stroke-width="5"/>');
 const [x,y,width,height]=await bounds(page);
 await page.locator('#duplicate').click();
 const [copyX,copyY]=await bounds(page);
 await drag(page,[copyX+50,copyY+40],[copyX+170,copyY+100]);
 const [movedX,movedY]=await bounds(page);
 await drag(page,[movedX+width,movedY+height],[movedX+150,movedY+40]);
 const [resizedX,resizedY,resizedWidth,resizedHeight]=await bounds(page);
 expect(resizedX-x).toBeGreaterThan(100);
 expect(resizedY-y).toBeGreaterThan(60);
 expect(resizedWidth/width).toBeCloseTo(1.5,1);
 expect(resizedHeight/height).toBeCloseTo(.5,1);
 const beforeRepeating=await page.evaluate(()=>localStorage.getItem('vector-lab'));

 await page.keyboard.press('Control+d');
 await page.locator('#duplicate').click();
 const [lastX,lastY,lastWidth,lastHeight]=await bounds(page);
 expect(lastX).toBeCloseTo(x+3*(resizedX-x),1);
 expect(lastY).toBeCloseTo(y+3*(resizedY-y),1);
 expect(lastWidth).toBeCloseTo(width*(resizedWidth/width)**3,1);
 expect(lastHeight).toBeCloseTo(height*(resizedHeight/height)**3,1);
 const strokes=await page.evaluate(()=>JSON.parse(localStorage.getItem('vector-lab'))[1].children.map(([,item])=>item.strokeWidth));
 expect(strokes).toEqual([5,5,5,5]);
 const afterRepeating=await page.evaluate(()=>localStorage.getItem('vector-lab'));
 await page.locator('#canvas-undo').click();await page.locator('#canvas-undo').click();
 expect(await page.evaluate(()=>localStorage.getItem('vector-lab'))).toBe(beforeRepeating);
 await page.locator('#canvas-redo').click();await page.locator('#canvas-redo').click();
 expect(await page.evaluate(()=>localStorage.getItem('vector-lab'))).toBe(afterRepeating);
});

test('duplicate repeats a group’s exact dimensions and starts fresh after selecting another object',async({page})=>{
 await openDrawing(page,'px','<path d="M100 100h40v40h-40z" fill="red"/><path d="M180 100h20v60h-20z" fill="blue"/>');
 await page.locator('#group-objects').click();
 await page.locator('#duplicate').click();
 for(const [axis,value] of [['x','150'],['y','180']]){
  const position=page.locator(`#position-${axis}`);
  await position.fill(value);await position.press('Enter');
 }
 const width=page.locator('#selection-width-label');
 await width.click();await width.fill('75');
 await expect(width).toHaveAttribute('data-pending','true');
 await width.press('Enter');
 await expect(page.locator('#dimension-width')).toHaveValue('75');
 await page.locator('#canvas').focus();await page.keyboard.press('ArrowUp');
 expect(await bounds(page)).toEqual([150,179,75,60]);
 await page.locator('#duplicate').click();
 expect(await bounds(page)).toEqual([200,258,56.25,60]);

 for(const point of [[110,115],[210,273]]){
  const {x,y}=await projectPoint(page,point);
  await page.mouse.click(x,y);
 }
 expect(await bounds(page)).toEqual([200,258,56.25,60]);
 await page.locator('#duplicate').click();
 expect(await bounds(page)).toEqual([220,278,56.25,60]);
});
