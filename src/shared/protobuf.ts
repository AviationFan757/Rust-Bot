/**
 * A small protobuf reader. It is deliberately forgiving: unknown fields are
 * skipped and missing ones are left out, so a Rust+ update that adds or drops
 * a field does not stop the relay.
 */
export type Scalar = "uint32" | "int32" | "sint32" | "uint64" | "int64" | "float" | "bool" | "string" | "bytes";
export type Field = { name: string; type: Scalar | Schema; repeated?: boolean };
export interface Schema { [fieldNumber: number]: Field }
export type Decoded = Record<string, unknown>;

class Reader {
  pos = 0;
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get done(): boolean { return this.pos >= this.bytes.length; }
  varint(): bigint {
    let result = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = this.bytes[this.pos++];
      if (byte === undefined) throw new Error("Truncated varint");
      result |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) return BigInt.asUintN(64, result);
    }
    throw new Error("Varint is too long");
  }
  take(length: number): Uint8Array {
    if (length > this.bytes.length - this.pos) throw new Error("Truncated field");
    return this.bytes.subarray(this.pos, (this.pos += length));
  }
  float(): number {
    const at = this.pos;
    this.take(4);
    return this.view.getFloat32(at, true);
  }
  skip(wire: number): void {
    if (wire === 0) this.varint();
    else if (wire === 1) this.take(8);
    else if (wire === 2) this.take(Number(this.varint()));
    else if (wire === 5) this.take(4);
    else throw new Error(`Unsupported wire type ${wire}`);
  }
}

const WIRE: Record<Scalar, number> = {
  uint32: 0, int32: 0, sint32: 0, uint64: 0, int64: 0, bool: 0, float: 5, string: 2, bytes: 2,
};

function readScalar(reader: Reader, type: Scalar): unknown {
  switch (type) {
    case "uint32": return Number(BigInt.asUintN(32, reader.varint()));
    case "int32": return Number(BigInt.asIntN(32, reader.varint()));
    case "sint32": {
      const raw = reader.varint();
      return Number((raw >> 1n) ^ -(raw & 1n));
    }
    // 64-bit values become strings, because Steam IDs do not fit in a JS number.
    case "uint64": return reader.varint().toString();
    case "int64": return BigInt.asIntN(64, reader.varint()).toString();
    case "bool": return reader.varint() !== 0n;
    case "float": return reader.float();
    case "string": return new TextDecoder().decode(reader.take(Number(reader.varint())));
    case "bytes": return reader.take(Number(reader.varint()));
  }
}

export function decode(bytes: Uint8Array, schema: Schema): Decoded {
  const reader = new Reader(bytes);
  const out: Decoded = {};
  while (!reader.done) {
    const tag = Number(reader.varint());
    const wire = tag & 7;
    const field = schema[tag >>> 3];
    const expected = field && (typeof field.type === "string" ? WIRE[field.type] : 2);
    if (!field || wire !== expected) {
      reader.skip(wire);
      continue;
    }
    const value = typeof field.type === "string"
      ? readScalar(reader, field.type)
      : decode(reader.take(Number(reader.varint())), field.type);
    if (field.repeated) ((out[field.name] ??= []) as unknown[]).push(value);
    else out[field.name] = value;
  }
  return out;
}
