/**
 * The towns in Devanagari, as Hindi and Marathi write them. "/" stands between two spellings.
 * Small differences (long and short vowels, dots, doubled letters) need no entry of their own: `fold` takes them out.
 */
const LIST = `Mumbai:मुंबई/बंबई/बॉम्बे Pune:पुणे/पूना Nagpur:नागपुर Nashik:नाशिक/नासिक Chhatrapati_Sambhajinagar:संभाजीनगर/छत्रपति संभाजीनगर/औरंगाबाद Ajanta:अजंता/अजिंठा Ellora:एलोरा/वेरूळ Shirdi:शिर्डी Kolhapur:कोल्हापुर Solapur:सोलापुर Satara:सातारा Mahabaleshwar:महाबळेश्वर Panchgani:पाचगणी/पंचगनी Lonavala:लोणावळा/लोनावला/खंडाळा Matheran:माथेरान Alibag:अलिबाग Raigad_Fort:रायगड Ratnagiri:रत्नागिरी Ganpatipule:गणपतीपुळे Pandharpur:पंढरपुर Miraj:मिरज Nanded:नांदेड Jalgaon:जळगाव Tadoba:ताडोबा Panaji:पणजी/पंजिम Margao:मडगांव/मडगाव Old_Goa:ओल्ड गोवा Vasco_da_Gama:वास्को Mapusa:म्हापसा Calangute:कलंगुट/बागा Anjuna:अंजुना Arambol:आरंबोल Palolem:पालोलेम
Bengaluru:बेंगलुरु/बंगलोर/बंगळुरू/बैंगलोर/बेंगलोर/बंगलुरु Mysuru:मैसूर/मैसुरु/म्हैसूर Mangaluru:मंगलुरु/मंगलोर/मंगळूर/मंगळुरू Hubballi:हुबली/हुबळी Dharwad:धारवाड़ Belagavi:बेलगावी/बेलगाम/बेळगाव/बेळगांव/बेलगांव Hampi:हंपी/हम्पी Hosapete:होसपेट/होस्पेट Badami:बादामी/बदामी Gokarna:गोकर्ण Udupi:उडुपी/उडपी Madikeri:मडिकेरी/कूर्ग/कुर्ग Chikkamagaluru:चिकमगलूर/चिकमंगळूर Hassan:हासन Shravanabelagola:श्रवणबेळगोळ/श्रवणबेलगोला Belur:बेलूर Vijayapura:विजयपुर/बीजापुर/विजापूर Bidar:बीदर Kalaburagi:कलबुर्गी/गुलबर्गा Shivamogga:शिमोगा/शिवमोगा Jog_Falls:जोग फॉल्स/जोग Murudeshwar:मुरुडेश्वर Karwar:कारवार Dandeli:दांडेली
Kochi:कोच्चि/कोची/कोचीन/एर्नाकुलम Thiruvananthapuram:तिरुवनंतपुरम/त्रिवेंद्रम/तिरुअनंतपुरम/त्रिवेंद्रम् Kozhikode:कोझिकोड/कालीकट Alappuzha:अलप्पुझा/आलप्पुझा/एलेप्पी/अलेप्पी/आलेप्पी Munnar:मुन्नार Thrissur:त्रिशूर Guruvayur:गुरुवायूर Varkala:वर्कला Kovalam:कोवलम Kollam:कोल्लम Kottayam:कोट्टायम/कुमारकोम Kannur:कन्नूर Kasaragod:कासरगोड Wayanad:वायनाड/वायनाड़ Palakkad:पालक्काड/पलक्कड़ Thekkady:थेक्कडी/ठेकडी Athirappilly:अथिरापल्ली
Chennai:चेन्नई/मद्रास Coimbatore:कोयंबटूर/कोइम्बतूर/कोईमतूर Madurai:मदुरै/मदुराई Kanyakumari:कन्याकुमारी Rameswaram:रामेश्वरम/रामेश्वर/धनुषकोडी Ooty:ऊटी/उटी Coonoor:कुन्नूर Kodaikanal:कोडाईकनाल/कोडैकनाल Thanjavur:तंजावुर/तंजौर/तंजावर Tiruchirappalli:तिरुचिरापल्ली/त्रिची Mamallapuram:महाबलीपुरम/ममल्लापुरम Kanchipuram:कांचीपुरम Vellore:वेल्लोर Salem:सेलम Tirunelveli:तिरुनेलवेली Nagercoil:नागरकोइल Kumbakonam:कुंभकोणम Chidambaram:चिदंबरम Tiruvannamalai:तिरुवन्नामलाई Karaikudi:कराईकुडी
Visakhapatnam:विशाखापट्टनम/विशाखापत्तनम/विशाखापट्टणम/विजाग/वाइजाग Vijayawada:विजयवाड़ा Tirupati:तिरुपति/तिरुमला Araku_Valley:अराकू/अरकू घाटी Amaravati:अमरावती Guntur:गुंटूर Nellore:नेल्लोर Rajahmundry:राजमुंदरी Kakinada:काकीनाडा Srisailam:श्रीशैलम Kurnool:कुरनूल Anantapur:अनंतपुर Lepakshi:लेपाक्षी Puttaparthi:पुट्टपर्थी Gandikota:गंडिकोटा Srikalahasti:श्रीकालहस्ती Hyderabad:हैदराबाद Secunderabad:सिकंदराबाद Warangal:वारंगल Palampet:पालमपेट Nizamabad:निजामाबाद Karimnagar:करीमनगर Khammam:खम्मम Bhadrachalam:भद्राचलम Nagarjuna_Sagar:नागार्जुन सागर Yadagirigutta:यादगिरिगुट्टा
Raipur:रायपुर Bilaspur:बिलासपुर Jagdalpur:जगदलपुर/बस्तर Chitrakote_Falls:चित्रकोट Durg:भिलाई Sirpur:सिरपुर Raigarh:रायगढ़ Ambikapur:अंबिकापुर Korba:कोरबा Dantewada:दंतेवाड़ा Bhubaneswar:भुवनेश्वर Puri:पुरी/जगन्नाथ पुरी/जगन्नाथपुरी Konark:कोणार्क Cuttack:कटक Rourkela:राउरकेला Sambalpur:संबलपुर Chilika_Lake:चिल्का/चिलिका Berhampur:ब्रह्मपुर/बरहामपुर Balasore:बालासोर Koraput:कोरापुट Baripada:बारीपदा Bhitarkanika:भितरकनिका Ranchi:रांची Jamshedpur:जमशेदपुर/टाटानगर Dhanbad:धनबाद Deoghar:देवघर Hazaribagh:हजारीबाग Bokaro:बोकारो Netarhat:नेतरहाट Parasnath:पारसनाथ
Kolkata:कोलकाता/कलकत्ता/कोलकत्ता/हावड़ा Siliguri:सिलीगुड़ी New_Jalpaiguri:न्यू जलपाईगुड़ी/जलपाईगुड़ी Darjeeling:दार्जिलिंग/दार्जीलिंग Kalimpong:कलिम्पोंग/कालिम्पोंग Kurseong:कर्सियांग Sundarbans:सुंदरबन Shantiniketan:शांतिनिकेतन Bishnupur:बिष्णुपुर/विष्णुपुर Murshidabad:मुर्शिदाबाद Digha:दीघा Malda:मालदा Durgapur:दुर्गापुर Asansol:आसनसोल Kharagpur:खड़गपुर Cooch_Behar:कूच बिहार/कूचबिहार Jaldapara:जलदापाड़ा Gangtok:गंगटोक/गंगतोक Pelling:पेलिंग Lachung:लाचुंग Lachen:लाचेन Namchi:नामची Ravangla:रावंगला Yuksom:युकसोम Tsomgo_Lake:त्सोमगो Nathu_La:नाथू ला/नाथुला
Guwahati:गुवाहाटी/गौहाटी/कामाख्या Kaziranga:काजीरंगा/काझीरंगा Jorhat:जोरहाट Majuli:माजुली Sivasagar:शिवसागर Dibrugarh:डिब्रूगढ़ Tinsukia:तिनसुकिया Tezpur:तेजपुर/तेझपूर Silchar:सिलचर Haflong:हाफलोंग Hajo:हाजो Manas:मानस Shillong:शिलांग/शिलाँग Cherrapunji:चेरापूंजी/सोहरा Nongriat:नोंगरियाट Dawki:डॉकी/डावकी Mawlynnong:मावलिनोंग/मॉलिनॉन्ग Jowai:जोवाई Tura:तुरा Mendipathar:मेंदीपाथर Itanagar:ईटानगर/इटानगर Naharlagun:नाहरलागुन Tawang:तवांग Ziro:जीरो घाटी Bomdila:बोमडिला Dirang:दिरांग Pasighat:पासीघाट Mechuka:मेचुका Namdapha:नामदफा
Kohima:कोहिमा Dimapur:दीमापुर Mokokchung:मोकोकचुंग Dzukou_Valley:जुकोउ Longwa:लोंगवा Imphal:इंफाल/इम्फाल Moirang:मोइरांग/लोकटक Ukhrul:उखरुल Aizawl:आइजोल/आइजॉल/ऐझॉल Champhai:चम्फाई Lunglei:लुंगलेई Serchhip:सेरछिप Agartala:अगरतला/आगरतळा Neermahal:नीरमहल Unakoti:उनाकोटी Dharmanagar:धर्मनगर Patna:पटना/पाटणा Gaya:गया जी Bodh_Gaya:बोधगया/बोध गया Nalanda:नालंदा Rajgir:राजगीर Vaishali:वैशाली Bhagalpur:भागलपुर Muzaffarpur:मुजफ्फरपुर Darbhanga:दरभंगा Madhubani:मधुबनी Sasaram:सासाराम
Varanasi:वाराणसी/बनारस/काशी Sarnath:सारनाथ Lucknow:लखनऊ/लखनौ Agra:आगरा/आग्रा/ताज महल/ताजमहल Fatehpur_Sikri:फतेहपुर सीकरी Mathura:मथुरा Vrindavan:वृंदावन Prayagraj:प्रयागराज/इलाहाबाद/अलाहाबाद Ayodhya:अयोध्या Kanpur:कानपुर Gorakhpur:गोरखपुर Kushinagar:कुशीनगर Jhansi:झांसी/झाशी Noida:नोएडा Ghaziabad:गाजियाबाद Meerut:मेरठ Aligarh:अलीगढ़ Bareilly:बरेली Dehradun:देहरादून/डेहराडून Haridwar:हरिद्वार Rishikesh:ऋषिकेश/हृषीकेश Mussoorie:मसूरी Nainital:नैनीताल Jim_Corbett:जिम कॉर्बेट/कॉर्बेट Kathgodam:काठगोदाम/हल्द्वानी Almora:अल्मोड़ा Ranikhet:रानीखेत Joshimath:जोशीमठ/औली Kedarnath:केदारनाथ Badrinath:बद्रीनाथ Gangotri:गंगोत्री Yamunotri:यमुनोत्री Lansdowne:लैंसडाउन
Shimla:शिमला/सिमला Manali:मनाली Kullu:कुल्लू/कुलू Kasol:कसोल/मणिकर्ण Dharamshala:धर्मशाला/मैक्लोडगंज/मॅक्लोडगंज Bir_Billing:बीर बिलिंग Dalhousie:डलहौजी/खज्जियार Chamba:चंबा Kasauli:कसौली Solan:सोलन Kaza:काजा/स्पीति/स्पिती Kangra:कांगड़ा/पालमपुर Paonta_Sahib:पांवटा साहिब Amritsar:अमृतसर/स्वर्ण मंदिर/सुवर्ण मंदिर Attari:अटारी/वाघा Ludhiana:लुधियाना Jalandhar:जालंधर Patiala:पटियाला Bathinda:बठिंडा/भटिंडा Anandpur_Sahib:आनंदपुर साहिब Pathankot:पठानकोट Mohali:मोहाली
Kurukshetra:कुरुक्षेत्र Gurugram:गुरुग्राम/गुड़गांव Ambala:अंबाला Panipat:पानीपत Karnal:करनाल Faridabad:फरीदाबाद Rohtak:रोहतक Hisar:हिसार Rewari:रेवाड़ी Kalka:कालका Panchkula:पंचकूला Jaipur:जयपुर Udaipur:उदयपुर Jodhpur:जोधपुर Jaisalmer:जैसलमेर/जैसलमेर Bikaner:बीकानेर Ajmer:अजमेर Pushkar:पुष्कर Mount_Abu:माउंट आबू/माउंट अबू/आबू Sawai_Madhopur:सवाई माधोपुर/रणथंभौर/रणथंबोर Kota:कोटा Bundi:बूंदी Chittorgarh:चित्तौड़गढ़/चित्तौड़/चित्तोड Alwar:अलवर/सरिस्का Bharatpur:भरतपुर Mandawa:मंडावा/शेखावाटी Kumbhalgarh:कुंभलगढ़
Ahmedabad:अहमदाबाद Vadodara:वडोदरा/बड़ौदा/बडोदा Surat:सूरत Rajkot:राजकोट Bhuj:भुज Dhordo:धोरडो/कच्छ/कच्छचे रण/कच्छ का रण Dholavira:धोलावीरा Dwarka:द्वारका Somnath:सोमनाथ Sasan_Gir:सासन गिर/गिर Junagadh:जूनागढ़ Gandhinagar:गांधीनगर Ekta_Nagar:एकता नगर/केवड़िया/स्टैच्यू ऑफ यूनिटी Patan:पाटन/पाटण Modhera:मोढेरा Jamnagar:जामनगर Porbandar:पोरबंदर Bhavnagar:भावनगर Palitana:पालीताना Champaner:चांपानेर/पावागढ़
Bhopal:भोपाल Indore:इंदौर/इंदूर Ujjain:उज्जैन Gwalior:ग्वालियर/ग्वाल्हेर Khajuraho:खजुराहो Orchha:ओरछा Jabalpur:जबलपुर Bhedaghat:भेड़ाघाट Sanchi:सांची Bhimbetka:भीमबेटका Mandu:मांडू Maheshwar:महेश्वर Omkareshwar:ओंकारेश्वर Pachmarhi:पचमढ़ी Kanha:कान्हा Bandhavgarh:बांधवगढ़ Amarkantak:अमरकंटक Satna:सतना Chitrakoot:चित्रकूट Ratlam:रतलाम
Delhi:दिल्ली/नई दिल्ली/नवी दिल्ली Chandigarh:चंडीगढ़ Puducherry:पुडुचेरी/पुदुचेरी/पांडिचेरी/पॉंडिचेरी/पाँडिचेरी Srinagar:श्रीनगर/कश्मीर/काश्मीर Gulmarg:गुलमर्ग Pahalgam:पहलगाम Jammu:जम्मू Katra:कटरा/वैष्णो देवी/वैष्णोदेवी Leh:लेह/लद्दाख/लडाख/लेह लद्दाख Kargil:कारगिल Port_Blair:पोर्ट ब्लेयर/अंडमान/हैवलॉक Daman:दमन Diu:दीव Kavaratti:कवरत्ती/लक्षद्वीप`

/** Two ways to write one sound become one. */
export const fold = (s: string) =>
  s
    .replace(/[\u093c\u200c\u200d]/g, '')
    .replace(/ँ/g, 'ं')
    .replace(/[ङञणनम]्(?=[क-धप-भ])/g, 'ं')
    .replace(/([क-ह])्\1/g, '$1')
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु')
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/ै/g, 'े')
    .replace(/[ौॉॅ]/g, 'ो')
    .replace(/ऐ/g, 'ए')
    .replace(/[औऑ]/g, 'ओ')
    .replace(/ळ/g, 'ल')
    .replace(/ण/g, 'न')
    .replace(/ष/g, 'श')

export const OWN_NAMES: [string, string[]][] = LIST.split(/\s+(?=[A-Z][A-Za-z_]*:)/).map((x) => {
  const [name = '', words = ''] = x.split(':')
  return [name.replace(/_/g, ' '), words.trim().split('/')]
})

/** What hangs on a name in Marathi and Hindi: from, to, in, of, until. The longest first. */
const TAILS = 'पासून मध्ये पर्यंत साठी नंतर वरून मधून कडे हून तून च्या चा ची चे ला ात त'.split(' ').map((x) => fold(x))
/** The name inside a word that carries an ending: पुण्याहून is पुणे, गोव्यात is गोवा. The ending says if he sets off there. */
export function stems(word: string): { stem: string; tail: string }[] {
  const out: { stem: string; tail: string }[] = []
  for (const tail of TAILS) {
    if (!word.endsWith(tail) || word.length - tail.length < 2) continue
    const s = word.slice(0, -tail.length)
    out.push({ stem: s, tail })
    if (s.endsWith('े')) out.push({ stem: s.slice(0, -1), tail })
    if (s.endsWith('्या')) for (const v of ['े', 'ा', 'ि', '']) out.push({ stem: s.slice(0, -3) + v, tail })
    else if (s.endsWith('ा')) out.push({ stem: s.slice(0, -1), tail })
  }
  return out
}
export const FROM_TAIL = new Set('पासून वरून मधून हून तून'.split(' ').map((x) => fold(x)))
