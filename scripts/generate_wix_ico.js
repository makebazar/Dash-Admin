const fs = require("node:fs")
const path = require("node:path")
const sharp = require("sharp")

const inputPath = path.join(process.cwd(), "public", "icons", "icon-512.png")
const outputPath = path.join(
  process.cwd(),
  "dashadmin-agent-dotnet",
  "DashAdminAgent",
  "Assets",
  "icon.ico"
)
const dashFragIcoPath = "c:\\Users\\Николай\\Desktop\\DashFrag\\app.ico"

async function createBmpIco(pngPath, icoPath) {
  try {
    const sizes = [16, 32, 48, 256]
    const images = []

    for (const size of sizes) {
      // 1. Get raw RGBA pixels from sharp
      const { data, info } = await sharp(pngPath)
        .resize(size, size)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })

      const width = info.width
      const height = info.height

      // Convert RGBA to BGRA and flip rows vertically (bottom-up)
      const xorMask = Buffer.alloc(width * height * 4)
      for (let y = 0; y < height; y++) {
        const srcRowStart = y * width * 4
        const destRowStart = (height - 1 - y) * width * 4
        for (let x = 0; x < width; x++) {
          const offset = x * 4
          const r = data[srcRowStart + offset]
          const g = data[srcRowStart + offset + 1]
          const b = data[srcRowStart + offset + 2]
          const a = data[srcRowStart + offset + 3]

          xorMask[destRowStart + offset] = b
          xorMask[destRowStart + offset + 1] = g
          xorMask[destRowStart + offset + 2] = r
          xorMask[destRowStart + offset + 3] = a
        }
      }

      // AND mask (1 bit per pixel, padded to 32-bit dwords per row)
      const bytesPerRow = Math.ceil(width / 32) * 4
      const andMask = Buffer.alloc(bytesPerRow * height) // filled with 0 (fully transparent regions are handled by XOR alpha channel)

      // BITMAPINFOHEADER (40 bytes)
      const bih = Buffer.alloc(40)
      bih.writeUInt32LE(40, 0) // biSize
      bih.writeInt32LE(width, 4) // biWidth
      bih.writeInt32LE(height * 2, 8) // biHeight (XOR + AND masks)
      bih.writeUInt16LE(1, 12) // biPlanes
      bih.writeUInt16LE(32, 14) // biBitCount
      bih.writeUInt32LE(0, 16) // biCompression (BI_RGB = 0)
      bih.writeUInt32LE(xorMask.length + andMask.length, 20) // biSizeImage
      bih.writeInt32LE(0, 24) // biXPelsPerMeter
      bih.writeInt32LE(0, 28) // biYPelsPerMeter
      bih.writeUInt32LE(0, 32) // biClrUsed
      bih.writeUInt32LE(0, 36) // biClrImportant

      const imageData = Buffer.concat([bih, xorMask, andMask])
      images.push({
        width: size === 256 ? 0 : size,
        height: size === 256 ? 0 : size,
        size: imageData.length,
        data: imageData,
      })
    }

    // Build ICO header (6 bytes)
    const header = Buffer.alloc(6)
    header.writeUInt16LE(0, 0) // Reserved
    header.writeUInt16LE(1, 2) // Type (1 = ICO)
    header.writeUInt16LE(images.length, 4) // Number of images

    // Build ICO directory entries (16 bytes per image)
    const dirEntries = []
    let currentOffset = 6 + images.length * 16

    for (const img of images) {
      const entry = Buffer.alloc(16)
      entry.writeUInt8(img.width, 0)
      entry.writeUInt8(img.height, 1)
      entry.writeUInt8(0, 2) // Color count
      entry.writeUInt8(0, 3) // Reserved
      entry.writeUInt16LE(1, 4) // Planes
      entry.writeUInt16LE(32, 6) // Bits per pixel
      entry.writeUInt32LE(img.size, 8) // Image size
      entry.writeUInt32LE(currentOffset, 12) // Image offset
      dirEntries.push(entry)
      currentOffset += img.size
    }

    // Concatenate all parts
    const icoData = Buffer.concat([
      header,
      ...dirEntries,
      ...images.map((img) => img.data),
    ])

    // Write to both project Assets and DashFrag desktop app
    fs.writeFileSync(icoPath, icoData)
    console.log(`Generated standard BMP ICO at: ${icoPath}`)
    
    fs.writeFileSync(dashFragIcoPath, icoData)
    console.log(`Generated standard BMP ICO at: ${dashFragIcoPath}`)
  } catch (err) {
    console.error("Failed to generate BMP ICO:", err)
    process.exit(1)
  }
}

createBmpIco(inputPath, outputPath)
