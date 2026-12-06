export type Product = {slug:string;name:string;category:string;description:string;from:number;unit:string;accent:string;specs:string[]};
export const products:Product[]=[
{slug:'labels-stickers',name:'Labels & Stickers',category:'Branding',description:'Precision-cut labels, product stickers and durable decals for brands that stand out.',from:0.18,unit:'piece',accent:'lime',specs:['Matte / gloss / transparent','Kiss-cut or die-cut','Custom dimensions']},
{slug:'race-numbers',name:'Race & Event Numbers',category:'Events',description:'Race bibs and event numbers with optional variable-data personalisation.',from:0.35,unit:'piece',accent:'orange',specs:['Water-resistant stock','Sequential numbering','CSV participant merge']},
{slug:'mtb-boards',name:'MTB Boards',category:'Sport',description:'Lightweight custom number plates built for the trail and race day.',from:2.4,unit:'board',accent:'blue',specs:['Flexible sizing','Drill-hole options','Weather-ready finish']},
{slug:'stamps',name:'Stamps',category:'Business',description:'Custom business and address stamps with crisp, repeatable impressions.',from:6.5,unit:'stamp',accent:'pink',specs:['Multiple stamp sizes','Self-inking options','Custom text and logo']},
{slug:'trophies',name:'Trophies',category:'Awards',description:'Personalised awards and trophies for events, teams and milestones.',from:12,unit:'piece',accent:'gold',specs:['Acrylic / wood / metal','Engraved names','Multiple shapes']},
{slug:'laser-cut-work',name:'Laser-cut Work',category:'Fabrication',description:'Custom laser-cut acrylic and wood parts, signage and creative objects.',from:8,unit:'job',accent:'violet',specs:['Acrylic / plywood','Custom dimensions','Vector artwork support']}
];
export function getProduct(slug:string){return products.find(p=>p.slug===slug)}
