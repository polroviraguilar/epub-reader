/** Map the actual CFI range from an EPUB iframe into the visible reading paper.
 * No generated elements enter the EPUB DOM, so the CFI and narration stay intact.
 */
export function bookmarkTop(range:Range|undefined,viewer:HTMLElement,paper:HTMLElement):number|undefined{
  if(!range)return;
  const frame=range.startContainer.ownerDocument?.defaultView?.frameElement;
  if(!frame)return;
  const frameRect=frame.getBoundingClientRect();
  const viewport=viewer.getBoundingClientRect();
  let rect=range.getBoundingClientRect();
  if(rect.height===0){
    const node=range.startContainer;
    if(node.nodeType===3&&node.textContent?.length){
      const clone=range.cloneRange(),start=Math.min(range.startOffset,node.textContent.length-1);
      clone.setStart(node,start);clone.setEnd(node,start+1);rect=clone.getBoundingClientRect();
    }else if(node.nodeType===1)rect=(node as Element).getBoundingClientRect();
  }
  if(!rect.height)return;
  const x=frameRect.left+rect.left,y=frameRect.top+rect.top;
  // A chapter can be rendered but be outside the viewport or a different
  // pagination column. Only show the marker on its actual visible line.
  if(x+Math.max(1,rect.width)<viewport.left-1||x>viewport.right+1||y<viewport.top-1||y>=viewport.bottom-1)return;
  return Math.round(y-paper.getBoundingClientRect().top);
}
