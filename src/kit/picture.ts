/**
 * A canvas as a file. Chrome packs a picture only while the page has nothing else to do, and puts it
 * off for seconds when something always moves. Somebody who saves a picture is waiting for it: after
 * a moment it is packed at once.
 */
export function picture(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((done, failed) => {
    let waiting = true;
    const finish = (file: Blob | null) => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      if (file?.size) done(file);
      else failed(new Error("The canvas is empty, or larger than this browser can pack."));
    };
    const timer = setTimeout(() => {
      try {
        const [head, data] = canvas.toDataURL(type, quality).split(",");
        const packed = /^data:([^;]+);base64$/.exec(head)?.[1];
        finish(packed ? new Blob([Uint8Array.from(atob(data), (sign) => sign.charCodeAt(0))], { type: packed }) : null);
      } catch (error) {
        // A canvas with a picture from another site cannot be read.
        waiting = false;
        failed(error);
      }
    }, 400);
    try {
      canvas.toBlob(finish, type, quality);
    } catch (error) {
      clearTimeout(timer);
      waiting = false;
      failed(error);
    }
  });
}
