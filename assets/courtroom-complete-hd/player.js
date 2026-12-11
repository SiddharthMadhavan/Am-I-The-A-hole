/** Canvas sprite player. Await play() to sequence one-shot animations. */
export class SpritePlayer {
  constructor(canvas, manifest, actor, baseURL = './') {
    this.canvas=canvas; this.ctx=canvas.getContext('2d');
    this.clips=manifest[actor]; this.baseURL=baseURL; this.cache=new Map();
    this.generation=0; this.canvas.width=384; this.canvas.height=240;
    this.ctx.imageSmoothingEnabled=false;
  }
  async preload(name) {
    const clip=this.clips[name];
    if(!clip) throw new Error('Unknown clip: '+name);
    return Promise.all(clip.frames.map(path=>{
      if(!this.cache.has(path)) this.cache.set(path,new Promise((resolve,reject)=>{
        const im=new Image(); im.onload=()=>resolve(im); im.onerror=reject;
        im.src=this.baseURL+path;
      }));
      return this.cache.get(path);
    }));
  }
  stop(){this.generation++;}
  async play(name,{loop=this.clips[name]?.loop}={}){
    const token=++this.generation, clip=this.clips[name], frames=await this.preload(name);
    let i=0;
    do {
      if(token!==this.generation) return false;
      this.ctx.clearRect(0,0,384,240); this.ctx.drawImage(frames[i],0,0);
      await new Promise(resolve=>setTimeout(resolve,clip.durationMs[i]));
      i++;
      if(i===frames.length && loop) i=0;
    } while(i<frames.length);
    return token===this.generation;
  }
  async action(name,follow='idle'){
    if(await this.play(name,{loop:false})) void this.play(follow);
  }
}
