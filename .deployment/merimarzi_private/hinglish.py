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

# Speech-only spellings. Keep the previous two pronunciation modes stable.
V2_HINDI = dict(pair.split('=') for pair in """
jeene=जीने aayegi=आएगी adhoori=अधूरी adhuri=अधूरी baad=बाद baaki=बाकी badalne=बदलने
bakwaas=बकवास banane=बनाने bilkul=बिल्कुल bure=बुरे chalegi=चलेगी cheezon=चीज़ों daag=दाग
dekhna=देखना dikhne=दिखने hafte=हफ्ते halka=हल्का hansi=हँसी har=हर isko=इसको jagah=जगह
jo=जो kam=कम karega=करेगा karo=करो khaali=खाली khatam=खत्म khud=ख़ुद laga=लगा likho=लिखो
mila=मिला na=ना niklega=निकलेगा padh=पढ़ par=पर poora=पूरा raat=रात rehne=रहने samajh=समझ
se=से seedha=सीधा subah=सुबह uthao=उठाओ ya=या zaroori=ज़रूरी
aa=आ aaj=आज ab=अब baarish=बारिश baithna=बैठना ban=बन haan=हाँ haath=हाथ hans=हँस
hi=ही hota=होता jaise=जैसे jayegi=जाएगी kal=कल kaun=कौन kehta=कहता kehti=कहती
naina=नैना kabir=कबीर paas=पास saath=साथ shararat=शरारत si=सी tak=तक wali=वाली
aane=आने aata=आता asli=असली badal=बदल bol=बोल dekho=देखो dena=देना dikha=दिखा
dobara=दोबारा gayi=गई kaise=कैसे mat=मत milne=मिलने sakta=सकता teen=तीन
aao=आओ bakchodi=बकचोदी chahiye=चाहिए dost=दोस्त gaane=गाने jaldi=जल्दी kharab=खराब
koi=कोई lekin=लेकिन mann=मन marzi=मर्ज़ी meri=मेरी ne=ने padho=पढ़ो peeche=पीछे
sahi=सही sakte=सकते wahi=वही wala=वाला wapas=वापस yaar=यार yahi=यही
sa=सा pahuncha=पहुँचा lao=लाओ kheench=खींच leta=लेता boli=बोली padte=पड़ते le=ले
leti=लेती usko=उसको pata=पता bajne=बजने beech=बीच likhti=लिखती rahe=रहे
baarish=बारिश bahaane=बहाने ginte=गिनते shayar=शायर poochhta=पूछता muskura=मुस्कुरा
taraf=तरफ़ dekhne=देखने natak=नाटक itni=इतनी nikalna=निकालना garam=गरम thandi=ठंडी
piyega=पिएगा pehchaani=पहचानी nikle=निकले panga=पंगा hatao=हटाओ badhao=बढ़ाओ
saala=साला pehchaan=पहचान bhejna=भेजना rakhte=रखते badalte=बदलते rehna=रहना
hila=हिला rukne=रुकने lagayi=लगाई likh=लिख diya=दिया baithi=बैठी maza=मज़ा
cheezein=चीज़ें saari=सारी aadatein=आदतें wahin=वहीं bacha=बचा muskurao=मुस्कुराओ
kab=कब kisne=किसने kahan=कहाँ pyaar=प्यार pyar=प्यार yaad=याद
khushi=खुशी udaas=उदास kahani=कहानी zindagi=ज़िंदगी dil=दिल
matlab=मतलब acha=अच्छा lagta=लगता lagti=लगती lagi=लगी subha=सुबह
""".split())
V2_LOANS = dict(pair.split('=') for pair in """
annual=ऐन्युअल board=बोर्ड box=बॉक्स brilliant=ब्रिलियंट button=बटन cutting=कटिंग duty=ड्यूटी
end=एण्ड evidence=एविडेन्स heading=हेडिंग icon=आइकन line=लाइन note=नोट notes=नोट्स
outcomes=आउटकम्स page=पेज pages=पेजेस performance=परफ़ॉर्मेंस pressure=प्रेशर
productive=प्रोडक्टिव red=रेड review=रिव्यू rough=रफ़ smart=स्मार्ट
screen=स्क्रीन font=फ़ॉन्ट chair=चेयर plan=प्लान coffee=कॉफ़ी handle=हैंडल drama=ड्रामा
canvas=कैनवस zoom=ज़ूम save=सेव web=वेब homepage=होमपेज links=लिंक्स music=म्यूज़िक
imagined=इमैजिन्ड scene=सीन thirty=थर्टी choose=चूज़ cursor=कर्सर blink=ब्लिंक
deadline=डेडलाइन band=बैंड lines=लाइन्स payment=पेमेंट kiss=किस output=आउटपुट romance=रोमांस
shape=शेप first=फर्स्ट attempt=अटेम्प्ट handmade=हैंडमेड pottery=पॉटरी confidence=कॉन्फिडेंस
tool=टूल by=बाय background=बैकग्राउंड dark=डार्क outline=आउटलाइन brown=ब्राउन steam=स्टीम
cooker=कुकर bucket=बकेट rim=रिम square=स्क्वेयर attitude=ऐटिट्यूड out=आउट size=साइज़
drawing=ड्रॉइंग version=वर्ज़न colours=कलर्स virtual=वर्चुअल real=रियल flirting=फ़्लर्टिंग
portfolio=पोर्टफ़ोलियो update=अपडेट response=रिस्पॉन्स side=साइड favourite=फ़ेवरेट
alignment=अलाइनमेंट confident=कॉन्फिडेंट talent=टैलेंट drawings=ड्रॉइंग्स mood=मूड
paragraph=पैराग्राफ़ content=कॉन्टेंट strategy=स्ट्रैटेजी useful=यूज़फ़ुल balance=बैलेंस
link=लिंक visitor=विज़िटर customer=कस्टमर hobby=हॉबी hustle=हसल autoplay=ऑटोप्ले
please=प्लीज़ funnel=फ़नल entry=एंट्री
""".split())
V2_HINTS = {**HINDI, **LOANS, **V2_HINDI, **V2_LOANS, 'do':'दो'}
V2_ANCHOR = re.compile(r'\b(?:chalegi|samajh|karo|bana|karega|rakho|likho|jeene|rehne|koi|yaar|haan|bhai|kaise|dost|chahiye|ka|ke|kuch|aaj|raat|kal|iska|uska|chai)\b|[\u0900-\u097f]',re.I)

def pronounce(script, mode):
    if mode not in ('mixed', 'phonetic', 'v2'):
        return script
    hints = V2_HINTS if mode == 'v2' else HINDI if mode == 'mixed' else {**HINDI, **LOANS}
    def replace(match):
        token = match[0]
        if token.isupper() or (token.lower() == 'main' and token != 'main'):
            return token
        if mode=='v2' and token.lower()=='do' and re.match(
                r'\s+(?:you|they|not|we|I|it|this|that|the)\b',match.string[match.end():],re.I):
            return token
        return hints.get(token.lower(), token)
    def line(text):
        if not ANCHOR.search(text) and not (mode == 'v2' and (V2_ANCHOR.search(text) or
                any(len(m[0])>=4 and m[0].lower() in V2_HINDI for m in TOKEN.finditer(text)))):
            return text
        if mode == 'v2':
            text = re.sub(r'(?<![\w/])aas-paas\b', 'आस-पास', text, flags=re.I)
        text = TOKEN.sub(replace, text)
        text = re.sub(r'नहीं कि(?=\s)', 'नहीं, कि', text)
        if mode in ('phonetic','v2'):
            text = re.sub(r', ([\u0900-\u097f]+) और ', r', \1, और ', text)
        if mode == 'v2':
            text = re.sub(r'कि (?=जगह|ड्यूटी|तरफ़|बात|दुनिया|सारी|चाय|कॉफ़ी|वेबसाइट|बैंड|क्या)', 'की ', text)
            text = text.replace('पढ़ कर', 'पढ़कर').replace('रफ़ बॉक्स','रफ बॉक्स')
            text = re.sub(r'([\u0900-\u097f])\s*:\s+', r'\1, ', text)
            text = re.sub(r'(एण्ड में|की जगह) (?=[\u0900-\u097f])', r'\1, ', text)
            text = re.sub(r'([\u0900-\u097f]) था और ', r'\1 था, और ', text)
            text = re.sub(r'([\u0900-\u097f]) जहाँ ', r'\1, जहाँ ', text)
            text = re.sub(r'([\u0900-\u097f])\s*$', r'\1।', text)
        text = re.sub(r'([\u0900-\u097f]):(?=\s)', r'\1,', text)
        return re.sub(r'([\u0900-\u097f])\.(?=\s|$)', r'\1।', text)
    result = '\n'.join(map(line, script.split('\n')))
    # V2 splits on sentence boundaries before sending text to the model.
    return result if mode == 'v2' or len(result) <= 2400 else script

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
