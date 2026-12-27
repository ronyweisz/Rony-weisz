// Bends a flat picture of the leg with the bending model: a fine mesh, drawn by the graphics chip.
export function warper(image,[x0,y0,x1,y1],columns=10,rows=90){
  const canvas=document.createElement('canvas'),g=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true});
  if(!g) return null;
  const shader=(type,text)=>{const s=g.createShader(type);g.shaderSource(s,text);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s));return s};
  const p=g.createProgram();
  g.attachShader(p,shader(g.VERTEX_SHADER,`#version 300 es
in vec2 at;in vec2 uv;uniform vec2 size;out vec2 t;void main(){t=uv;gl_Position=vec4(at.x/size.x*2.-1.,1.-at.y/size.y*2.,0,1);}`));
  g.attachShader(p,shader(g.FRAGMENT_SHADER,`#version 300 es
precision highp float;in vec2 t;uniform sampler2D leg;uniform vec3 light;uniform float strength;out vec4 o;
void main(){vec4 c=texture(leg,t);o=vec4(min(c.rgb*light,vec3(c.a)),c.a)*strength;}`));
  g.linkProgram(p);g.useProgram(p);
  const count=(columns+1)*(rows+1),uv=new Float32Array(count*2),model=[],index=[],at=new Float32Array(count*2);
  for(let r=0,i=0;r<=rows;r++) for(let c=0;c<=columns;c++,i++){
    uv[i*2]=c/columns;uv[i*2+1]=r/rows;model.push([x0+(x1-x0)*c/columns,y0+(y1-y0)*r/rows]);
    if(r<rows && c<columns) index.push(i,i+1,i+columns+1,i+1,i+columns+2,i+columns+1);
  }
  const attribute=(name,data,use)=>{const b=g.createBuffer(),l=g.getAttribLocation(p,name);g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,data,use);g.enableVertexAttribArray(l);g.vertexAttribPointer(l,2,g.FLOAT,false,0,0);return b};
  attribute('uv',uv,g.STATIC_DRAW);
  const moving=attribute('at',at,g.DYNAMIC_DRAW);
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint16Array(index),g.STATIC_DRAW);
  g.bindTexture(g.TEXTURE_2D,g.createTexture());
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,image);g.generateMipmap(g.TEXTURE_2D);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
  g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
  const u=n=>g.getUniformLocation(p,n),size=u('size'),light=u('light'),strength=u('strength');
  // map: model coordinates → target coordinates; k: target pixels per target unit.
  return {get lost(){return g.isContextLost()},draw(width,height,k,map,tone,alpha){
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    model.forEach((q,i)=>{const [x,y]=map(q);at[i*2]=x*k;at[i*2+1]=y*k});
    g.viewport(0,0,width,height);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);
    g.bindBuffer(g.ARRAY_BUFFER,moving);g.bufferSubData(g.ARRAY_BUFFER,0,at);
    g.uniform2f(size,width,height);g.uniform3f(light,...tone);g.uniform1f(strength,alpha);
    g.drawElements(g.TRIANGLES,index.length,g.UNSIGNED_SHORT,0);
    return canvas;
  }};
}
