import mongoose from 'mongoose';

// The admin's notice to everyone. Only the latest one is kept.
const schema = new mongoose.Schema({
  text: { type: String, required: true, maxlength: 600 },
  by: { type: mongoose.Schema.Types.ObjectId, required: true },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model('Notice', schema);
