/* Exhibit meshes + STEP 4A Exhibit 08 integration */
(() => {
  const entries = [
    { id: "08", level: 1, file: "exhibit-08.bin", quadFile: "exhibit-08-quad.bin",
      texFile: "exhibit-08-core.png", title: "08 一字金輪曼荼羅",
      x: -1.80, y: -2.98, z: 1.15, top: 2.266 },
    { id: 10, level: 2, file: "exhibit-10.bin", title: "10 金銅蓮華唐草文金剛盤",
      x: 1.24, y: -7.18, top: 5.510 },
    { id: 11, level: 2, file: "exhibit-11.bin", title: "11 金銅五大明王五鈷鈴",
      x: -1.12, y: -7.18, top: 6.134 },
  ];
  let visible = true;
  function parseBin(buf, strideFloats) {
    const dv = new DataView(buf);
    const vc = dv.getUint32(0, true), ic = dv.getUint32(4, true);
    const vb = vc * strideFloats * 4;
    return {
      vertices: new Float32Array(buf, 8, vc * strideFloats),
      indices: new Uint16Array(buf, 8 + vb, ic),
    };
  }
  function loadImg(url) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("Texture load failed: " + url));
      im.src = url;
    });
  }
  async function load(cb) {
    const out = [];
    for (const e of entries) {
      const r = await fetch(e.file);
      if (!r.ok) throw new Error("Fetch failed: " + e.file);
      const item = { ...e, ...parseBin(await r.arrayBuffer(), 11), quad: null, img: null };
      if (e.quadFile && e.texFile) {
        const [qr, img] = await Promise.all([fetch(e.quadFile), loadImg(e.texFile)]);
        if (!qr.ok) throw new Error("Fetch failed: " + e.quadFile);
        item.quad = parseBin(await qr.arrayBuffer(), 8);
        item.img = img;
      }
      out.push(item);
    }
    if (typeof cb === "function") cb(out);
    return out;
  }
  function gpuPass(gl, shader, canvas, lens) {
    const fStr = Number(lens).toFixed(4);
    const vs1 = `attribute vec3 aP,aN,aC; attribute vec2 aM;
      uniform vec3 eye,right,up,forward; uniform float ratio; varying vec3 vC;
      void main(){ vec3 d=aP-eye; float z=dot(d,forward);
        gl_Position=vec4(dot(d,right)*${fStr}/ratio, dot(d,up)*${fStr}, 1.000957*z-.11005, z);
        vec3 n=normalize(aN);
        float l=.74+.26*clamp(n.z*.5+.5,0.,1.)+.24*max(0.,dot(n,normalize(vec3(.3,-.8,.5))));
        float sp=pow(max(0.,dot(n,normalize(vec3(.2,-.6,.7)))),mix(24.,6.,aM.x))*(.1+.35*aM.y);
        vC=aC*l+vec3(sp); }`;
    const fs1 = `precision mediump float; varying vec3 vC;
      void main(){ gl_FragColor=vec4(clamp(vC,0.,1.),1.); }`;
    const vs2 = `attribute vec3 aP,aN; attribute vec2 aU;
      uniform vec3 eye,right,up,forward; uniform float ratio; varying vec2 vU; varying float vL;
      void main(){ vec3 d=aP-eye; float z=dot(d,forward);
        gl_Position=vec4(dot(d,right)*${fStr}/ratio, dot(d,up)*${fStr}, 1.000957*z-.11005, z);
        vU=aU; vL=.85+.20*max(0.,dot(normalize(aN),normalize(vec3(.18,-.88,.44)))); }`;
    const fs2 = `precision mediump float; uniform sampler2D uT; varying vec2 vU; varying float vL;
      void main(){ gl_FragColor=vec4(clamp(texture2D(uT,vU).rgb*vL,0.,1.),1.); }`;
    function mkProg(v, f) {
      const p = gl.createProgram();
      gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, v));
      gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, f));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    }
    const p1 = mkProg(vs1, fs1), p2 = mkProg(vs2, fs2);
    const u1 = Object.fromEntries(["eye","right","up","forward","ratio"].map(k=>[k,gl.getUniformLocation(p1,k)]));
    const a1 = Object.fromEntries(["aP","aN","aC","aM"].map(k=>[k,gl.getAttribLocation(p1,k)]));
    const u2 = Object.fromEntries(["eye","right","up","forward","ratio","uT"].map(k=>[k,gl.getUniformLocation(p2,k)]));
    const a2 = Object.fromEntries(["aP","aN","aU"].map(k=>[k,gl.getAttribLocation(p2,k)]));
    let mBufs = [], qBufs = [];
    function set(meshes) {
      mBufs = []; qBufs = [];
      for (const m of meshes || []) {
        const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
        gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
        const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
        mBufs.push({ vb, ib, cnt: m.indices.length });
        if (m.quad && m.img) {
          const qv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qv);
          gl.bufferData(gl.ARRAY_BUFFER, m.quad.vertices, gl.STATIC_DRAW);
          const qi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, qi);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.quad.indices, gl.STATIC_DRAW);
          const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.img);
          gl.generateMipmap(gl.TEXTURE_2D);
          qBufs.push({ qv, qi, cnt: m.quad.indices.length, tx });
        }
      }
    }
    function draw(eye, basis) {
      if (!visible) return;
      const ratio = canvas.width / Math.max(1, canvas.height);
      if (mBufs.length) {
        gl.useProgram(p1);
        for (const [k, v] of Object.entries({ eye, ...basis })) gl.uniform3fv(u1[k], v);
        gl.uniform1f(u1.ratio, ratio);
        for (const b of mBufs) {
          gl.bindBuffer(gl.ARRAY_BUFFER, b.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ib);
          gl.enableVertexAttribArray(a1.aP); gl.vertexAttribPointer(a1.aP, 3, gl.FLOAT, false, 44, 0);
          gl.enableVertexAttribArray(a1.aN); gl.vertexAttribPointer(a1.aN, 3, gl.FLOAT, false, 44, 12);
          gl.enableVertexAttribArray(a1.aC); gl.vertexAttribPointer(a1.aC, 3, gl.FLOAT, false, 44, 24);
          gl.enableVertexAttribArray(a1.aM); gl.vertexAttribPointer(a1.aM, 2, gl.FLOAT, false, 44, 36);
          gl.drawElements(gl.TRIANGLES, b.cnt, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (qBufs.length) {
        gl.useProgram(p2);
        for (const [k, v] of Object.entries({ eye, ...basis })) gl.uniform3fv(u2[k], v);
        gl.uniform1f(u2.ratio, ratio);
        gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u2.uT, 0);
        for (const q of qBufs) {
          gl.bindTexture(gl.TEXTURE_2D, q.tx);
          gl.bindBuffer(gl.ARRAY_BUFFER, q.qv); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, q.qi);
          gl.enableVertexAttribArray(a2.aP); gl.vertexAttribPointer(a2.aP, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(a2.aN); gl.vertexAttribPointer(a2.aN, 3, gl.FLOAT, false, 32, 12);
          gl.enableVertexAttribArray(a2.aU); gl.vertexAttribPointer(a2.aU, 2, gl.FLOAT, false, 32, 24);
          gl.drawElements(gl.TRIANGLES, q.cnt, gl.UNSIGNED_SHORT, 0);
        }
      }
    }
    return { set, draw };
  }
  function softwareFaces(meshes) {
    if (!visible) return [];
    return (meshes || []).flatMap(({ vertices, indices }) => {
      const pts = [], nms = [], cls = [];
      for (let i = 0; i < vertices.length; i += 11) {
        pts.push(Array.from(vertices.subarray(i, i + 3)));
        nms.push(Array.from(vertices.subarray(i + 3, i + 6)));
        cls.push(Array.from(vertices.subarray(i + 6, i + 9)));
      }
      const faces = [];
      for (let i = 0; i < indices.length; i += 3) {
        const ids = indices.subarray(i, i + 3), n = nms[ids[0]];
        const l = 0.76 + 0.64 * Math.max(0, 0.28 * n[1] + 0.96 * n[2]);
        faces.push({ vertices: Array.from(ids, d => pts[d]), normal: n,
          color: cls[ids[0]].map((c, ch) => Math.min(1, (c + cls[ids[1]][ch] + cls[ids[2]][ch]) / 3 * l)),
          surface: 0, doubleSide: true });
      }
      return faces;
    });
  }
  globalThis.MuseumExhibits = {
    entries, get visible() { return visible; }, set visible(v) { visible = Boolean(v); },
    load, gpuPass, softwareFaces,
  };
})();