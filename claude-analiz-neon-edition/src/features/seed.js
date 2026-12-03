import { store } from '../core/store.js';
import { flushEntities } from '../data/repos.js';

export async function ensureSeedData() {
  if (store.notes.size > 0 || store.folders.size > 0) return false;

  const now = Date.now();
  const folders = [
    {
      id: 'fld_fizik2',
      name: 'Fizik 2',
      parentId: null,
      order: 'b00011',
      pinned: false,
      collapsedLocal: false,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'fld_elektro',
      name: 'Elektrostatik',
      parentId: 'fld_fizik2',
      order: 'b00011',
      pinned: false,
      collapsedLocal: false,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'fld_kimya',
      name: 'Kimya',
      parentId: null,
      order: 'b00021',
      pinned: false,
      collapsedLocal: false,
      updatedAt: now,
      deletedAt: null
    }
  ];

  const notes = [
    {
      id: 'note_gauss_seed',
      folderId: 'fld_elektro',
      title: 'Gauss Yasası & Elektrik Akısı',
      order: 'b00011',
      pinned: true,
      tags: ['Fizik 2', 'Sınav'],
      progressBlockId: 'blk_gauss_3',
      progressRatio: 0.75,
      isQuickNote: false,
      isSeed: true,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'note_termo_seed',
      folderId: 'fld_kimya',
      title: 'Kimyasal Denge ve Hız',
      order: 'b00011',
      pinned: false,
      tags: ['Kimya', 'AYT'],
      progressBlockId: null,
      progressRatio: 0,
      isQuickNote: false,
      isSeed: true,
      updatedAt: now,
      deletedAt: null
    }
  ];

  const blocks = [
    {
      id: 'blk_gauss_1',
      noteId: 'note_gauss_seed',
      order: 'b00011',
      kind: 'card',
      html: '<h2>1. Elektrik Akısı ve İntegral Formu</h2><p>Bir yüzeyden geçen <mark class="hl-yellow">elektrik alan çizgilerinin yoğunluğu</mark> akıyı verir. Kapalı bir Gauss yüzeyi için toplam akı, yüzey içindeki net yüke bağlıdır:</p><div class="math-block">$$\\Phi_E = \\oint_S \\vec{E} \\cdot d\\vec{A} = \\frac{Q_{\\text{iç}}}{\\varepsilon_0}$$</div>',
      pins: ['purple'],
      premise: 'Simetri varsa (küre, silindir, düzlem) E büyüklüğü yüzey boyunca sabit çıkar ve integral dışına alınır.',
      sideNote: 'Sınavda en sık kaçırılan nokta: dışarıdaki yükler E alanını etkiler ama toplam net akıyı değiştirmez.',
      pageBreak: false,
      passed: true,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'blk_gauss_2',
      noteId: 'note_gauss_seed',
      order: 'b00021',
      kind: 'card',
      html: '<h2>2. Simetri Geometrileri Karşılaştırma Tablosu</h2><table class="ce-table"><thead><tr><th>Geometri</th><th>Gauss Yüzeyi</th><th>Alan Bağıntısı</th></tr></thead><tbody><tr><td>Noktasal / Küresel Yük</td><td>Eşmerkezli Küre</td><td>$E = \\frac{kQ}{r^2}$</td></tr><tr><td>Sonsuz Yüklü Tel</td><td>Eşeksenli Silindir</td><td>$E = \\frac{\\lambda}{2\\pi\\varepsilon_0 r}$</td></tr><tr><td>Sonsuz İletken Levha</td><td>Silindirik Kutu</td><td>$E = \\frac{\\sigma}{2\\varepsilon_0}$</td></tr></tbody></table>',
      pins: ['amber'],
      premise: '',
      sideNote: '',
      pageBreak: false,
      passed: true,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'blk_gauss_3',
      noteId: 'note_gauss_seed',
      order: 'b00031',
      kind: 'card',
      html: '<h2>3. Örnek Soru — İç İçe Küresel Kabuk</h2><p>Yarıçapı $R$ olan iletken küreye $+2q$, eşmerkezli $2R$ yarıçaplı kabuğa $-3q$ yükü veriliyor. $r = 1{,}5R$ noktasındaki elektrik alanın yönü ve büyüklüğü nedir?</p><div class="choices"><div class="choice-line">A) İçeri doğru, $2kq / (2{,}25R^2)$</div><div class="choice-line">B) Dışarı doğru, $2kq / (2{,}25R^2)$</div><div class="choice-line">C) Dışarı doğru, $kq / (2{,}25R^2)$</div></div>',
      pins: ['red'],
      premise: 'r = 1,5R çaplı Gauss küresi yalnızca içteki +2q yükünü kapsar; dıştaki -3q kapsanmaz.',
      sideNote: 'Tek-kart düzenleme oturumu: kartın içine tıklayarak yalnızca bu kartı düzenleyebilirsiniz.',
      pageBreak: false,
      passed: false,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'blk_gauss_4',
      noteId: 'note_gauss_seed',
      order: 'b00041',
      kind: 'card',
      html: '<h2>4. İletkenlerde Elektrostatik Denge</h2><p>Denge hâlindeki bir iletkenin içinde elektrik alan sıfırdır ($\\vec{E}_{\\text{iç}} = 0$) ve tüm net yük dış yüzeyde toplanır.</p>',
      pins: [],
      premise: '',
      sideNote: 'Klasörleri ve kartları fare veya parmakla sürükleyip yeniden sıralayabilirsiniz.',
      pageBreak: false,
      passed: false,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: 'blk_termo_1',
      noteId: 'note_termo_seed',
      order: 'b00011',
      kind: 'card',
      html: '<h2>Le Chatelier İlkesi ve Kimyasal Denge</h2><p>Endotermik bir tepkimede $\\ce{N2O4(g) + \\text{ısı} <=> 2NO2(g)}$ sıcaklık artırılırsa denge ürünler yönüne kayar ve $K_c$ büyür.</p>',
      pins: ['amber'],
      premise: 'Katalizör yalnızca aktivasyon enerjisini düşürür; K_c değerini değiştirmez.',
      sideNote: '',
      pageBreak: false,
      passed: false,
      updatedAt: now,
      deletedAt: null
    }
  ];

  store.hydrate({ folders, notes, blocks, settings: [...store.settings.entries()].map(([key, value]) => ({ key, value })) });
  await flushEntities({ folders, notes, blocks });
  return true;
}
