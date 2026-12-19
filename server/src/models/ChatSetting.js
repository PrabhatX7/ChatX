import mongoose from 'mongoose';

const { Schema } = mongoose;

// Settings shared by the two people of one chat (for now: disappearing messages). One document per pair,
// with the two ids in sorted order so both people find the same one.
const schema = new Schema(
  {
    a: { type: Schema.Types.ObjectId, required: true },
    b: { type: Schema.Types.ObjectId, required: true },
    ttl: { type: Number, default: 0 }, // 0 = off, -1 = after seen and left, otherwise ms after seen
    by: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);
schema.index({ a: 1, b: 1 }, { unique: true });

export const pairOf = (x, y) => (String(x) < String(y) ? [String(x), String(y)] : [String(y), String(x)]);

export default mongoose.model('ChatSetting', schema);
