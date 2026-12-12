"""Local Divya pronunciation hints and conservative mono PCM mastering."""
from array import array
import io
import re
import sys
import wave

# These spellings are only passed to the synthesizer. Never write them to a post.
HINDI = dict(pair.split('=') for pair in """
ek=एक naya=नया nayi=नई aaya=आया aayi=आई nahi=नहीं nahin=नहीं ki=कि hum=हम uske=उसके liye=लिए
aur=और bana=बना dete=देते hain=हैं hai=है bechara=बेचारा mein=में khada=खड़ा sochta=सोचता
bhai=भाई mujhe=मुझे pehle=पहले toh=तो kar=कर lo=लो bhi=भी kuch=कुछ ko=को thoda=थोड़ा
thodi=थोड़ी agar=अगर tum=तुम humne=हमने maine=मैंने main=मैं kyun=क्यों kabhi=कभी kya=क्या
abhi=अभी kaam=काम sirf=सिर्फ itna=इतना phir=फिर chal=चल raha=रहा rahi=रही ka=का ke=के
kaafi=काफ़ी chai=चाय apna=अपना apni=अपनी apne=अपने shaam=शाम ho=हो baithe=बैठे dono=दोनों
chhota=छोटा chhoti=छोटी chuke=चुके naam=नाम upar=ऊपर neeche=नीचे socho=सोचो khula=खुला
purana=पुराना purane=पुराने tha=था thi=थी uska=उसका uski=उसकी woh=वो hua=हुआ hui=हुई
bas=बस bolo=बोलो duniya=दुनिया karni=करनी karne=करने karta=करता karte=करते karti=करती
rakho=रखो banao=बनाओ achha=अच्छा achhi=अच्छी achcha=अच्छा ajeeb=अजीब thik=ठीक theek=ठीक
isliye=इसलिए jahan=जहाँ chalo=चलो kisi=किसी pasand=पसंद waqt=वक़्त baat=बात bahut=बहुत
""".split())
LOANS = {'idea':'आइडिया', 'folder':'फोल्डर', 'logo':'लोगो', 'colour':'कलर', 'color':'कलर',
         'palette':'पैलेट', 'corner':'कॉर्नर', 'try':'ट्राइ', 'website':'वेबसाइट', 'notebook':'नोटबुक',
         'internet':'इंटरनेट', 'pixel':'पिक्सल', 'pixels':'पिक्सल्स', 'cup':'कप', 'art':'आर्ट'}
TOKEN = re.compile(r'https?://\S+|\[[^]\n]+\]|\S+@\S+|(?<![\w@#./-])[a-zA-Z]+(?![\w/-])')
ANCHOR = re.compile(r'\b(?:ek|nahi|nahin|bhai|hain|hai|mujhe|thodi|thoda|aur|toh|apni|kaafi|bhi|kyun|kya|abhi|mein|liye|pehle|socho)\b', re.I)

def pronounce(script, mode):
    if mode not in ('mixed', 'phonetic'):
        return script
    hints = HINDI if mode == 'mixed' else {**HINDI, **LOANS}
    def replace(match):
        token = match[0]
        if token.isupper() or (token.lower() == 'main' and token != 'main'):
            return token
        return hints.get(token.lower(), token)
    def line(text):
        if not ANCHOR.search(text):
            return text
        text = TOKEN.sub(replace, text)
        text = re.sub(r'नहीं कि(?=\s)', 'नहीं, कि', text)
        if mode == 'phonetic':
            text = re.sub(r', ([\u0900-\u097f]+) और ', r', \1, और ', text)
        text = re.sub(r'([\u0900-\u097f]):(?=\s)', r'\1,', text)
        return re.sub(r'([\u0900-\u097f])\.(?=\s|$)', r'\1।', text)
    result = '\n'.join(map(line, script.split('\n')))
    return result if len(result) <= 2400 else script

def finish(wav, preserve_breaks=False):
    """Trim only quiet borders, leave speech tempo intact and retain headroom."""
    with wave.open(io.BytesIO(wav), 'rb') as src:
        if src.getnchannels()!=1 or src.getsampwidth()!=2 or sys.byteorder!='little':
            return wav
        rate = src.getframerate()
        pcm = array('h', src.readframes(src.getnframes()))
    frame = rate // 100
    # Locate speech at 10 ms resolution. Keep generous margins for consonants.
    voiced = [i for i in range(0, len(pcm), frame)
              if max(map(abs, pcm[i:i+frame]), default=0) > 150]
    if not voiced:
        return wav
    start = max(0, voiced[0] - 12*frame)
    end = min(len(pcm), voiced[-1] + 19*frame)
    trimmed = array('h')
    # The worker inserts 450/850 ms of exact zeros for explicit breaks.
    # Bound the *combined* pause so model padding doesn't stack on top.
    for left, right in zip(voiced, voiced[1:]):
        if right-left <= 58*frame:
            continue
        keep = 42
        if preserve_breaks:
            quiet = pcm[left:right].tobytes()
            if bytes(2*round(rate*0.85)) in quiet:
                keep = 91
            elif bytes(2*round(rate*0.45)) in quiet:
                keep = 51
        if right-left <= keep*frame:
            continue
        cut = left + (keep-20)*frame
        resume = right - 20*frame
        for k in range(frame):
            pcm[cut-1-k] = round(pcm[cut-1-k]*k/frame)
            pcm[resume+k] = round(pcm[resume+k]*k/frame)
        trimmed.extend(pcm[start:cut])
        start = resume
    trimmed.extend(pcm[start:end])
    peak = max(map(abs, trimmed))
    gain = min(3.55, 26000/peak)
    fade = min(frame,len(trimmed)//2)
    for i in range(fade):
        trimmed[i] = round(trimmed[i]*i/fade)
        trimmed[-1-i] = round(trimmed[-1-i]*i/fade)
    data = array('h', (round(x*gain) for x in trimmed))
    out = io.BytesIO()
    with wave.open(out, 'wb') as dest:
        dest.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        dest.writeframes(data.tobytes())
    return out.getvalue()
