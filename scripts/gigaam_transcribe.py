import onnx_asr
import sys
import json
import os

# Keywords for rule-based speaker detection
ADMIN_KEYWORDS = [
    "здравствуйте", "привет", "добрый", "аккаунт", "ранее", "зарегистрирован",
    "баланс", "рублей", "рубля", "копеек", "карта", "наличные", "оплата",
    "bootcamp", "про", "vip", "стандарт", "свободно", "приятной игры",
    "пожалуйста", "пакет", "час стоит"
]

CLIENT_KEYWORDS = [
    "хочу", "поиграть", "сколько", "какие", "свободные", "посади", "тариф",
    "минут", "часов", "часа", "комп", "пк", "места", "зона"
]

def transcribe_with_timestamps(audio_path: str):
    model = onnx_asr.load_model("gigaam-v3-ctc")
    timed_model = model.with_timestamps()
    
    result = timed_model.recognize(audio_path)
    
    tokens = result.tokens if result.tokens else []
    timestamps = result.timestamps if result.timestamps else []
    
    # Group tokens into words with start and end times
    words = []
    current_word = ""
    word_start = None
    
    for i, (token, ts) in enumerate(zip(tokens, timestamps)):
        clean_token = token.replace("\u2581", " ")
        is_space_prefix = token.startswith("\u2581") or token.startswith(" ") or token == " "
        
        if is_space_prefix:
            if current_word.strip():
                words.append({
                    "word": current_word.strip(),
                    "start": word_start,
                    "end": ts
                })
            current_word = clean_token
            word_start = ts
        else:
            if word_start is None:
                word_start = ts
            current_word += clean_token
            
    if current_word.strip():
        words.append({
            "word": current_word.strip(),
            "start": word_start,
            "end": timestamps[-1] if timestamps else word_start
        })
        
    # Group words into segments based on pauses > 0.8s (prevents chopping sentences)
    segments = []
    current_segment_words = []
    prev_end = 0.0
    
    for w in words:
        if current_segment_words and (w["start"] - prev_end) >= 0.8:
            segments.append({
                "start": current_segment_words[0]["start"],
                "end": prev_end,
                "text": " ".join([sw["word"] for sw in current_segment_words])
            })
            current_segment_words = []
        
        current_segment_words.append(w)
        prev_end = w["end"]
        
    if current_segment_words:
        segments.append({
            "start": current_segment_words[0]["start"],
            "end": prev_end,
            "text": " ".join([sw["word"] for sw in current_segment_words])
        })
        
    # Create output structure
    dialogue = []
    for seg in segments:
        text = seg["text"]
        formatted_text = text[0].upper() + text[1:] if len(text) > 0 else text
        dialogue.append({
            "speaker": "Неизвестно", # Default value, will be populated by LLM
            "text": formatted_text,
            "start": seg["start"],
            "end": seg["end"]
        })
        
    # Build timed transcription representation for the LLM
    transcription_lines = []
    for i, seg in enumerate(segments):
        start_s = seg["start"]
        if i > 0:
            gap = start_s - segments[i-1]["end"]
            if gap >= 0.8:
                transcription_lines.append(f"[пауза {gap:.1f}с]")
        transcription_lines.append(f"[{start_s:.1f}с] {seg['text']}")
        
    return {
        "dialogue": dialogue,
        "timed_transcript": "\n".join(transcription_lines)
    }

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python gigaam_transcribe.py <audio_path> <output_json_path>")
        sys.exit(1)
        
    audio_path = sys.argv[1]
    output_json_path = sys.argv[2]
    
    if not os.path.exists(audio_path):
        print(f"Error: file {audio_path} does not exist")
        sys.exit(1)
        
    try:
        res = transcribe_with_timestamps(audio_path)
        with open(output_json_path, "w", encoding="utf-8") as f:
            json.dump(res, f, ensure_ascii=False, indent=2)
        print("SUCCESS")
    except Exception as e:
        print(f"Error during transcription: {e}")
        sys.exit(1)
