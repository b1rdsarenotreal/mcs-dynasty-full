// Made-up names for international players. Each country has its own first and
// last names, and a player's name only ever comes from his own country's lists.
// Any match with a real person is a coincidence.

const N = {
  VEN: {
    first: 'Adrián Alexander Alfonso Andrés Ángel Argenis Asdrúbal César Darwin Deivis Eduardo Efrén Eliézer Endy Engelbert Enyel Ernesto Félix Franklin Freddy Gleyber Gregorio Héctor Henderson Isbel Jeferson Jesús Jhonny Jonathan José Juan Kerwin Keyner Leonel Luis Maikel Manuel Marlon Miguel Moisés Néstor Oswaldo Pastor Rafael Ramón Renny Robert Rougned Rubén Wilfredo Wilker Wilmer Yonathan Yorman Yohander Yoel Yerwin Yunior',
    last: 'Acosta Altuve Aponte Aranguren Arcia Arteaga Avendaño Barrios Betancourt Blanco Bracho Briceño Cabello Camejo Cárdenas Castellanos Cedeño Chacón Chirinos Colmenares Contreras Escalona Escobar Figuera Flores Freites Galíndez Gamboa Graterol Guédez Guevara Hernández Infante Jaspe Landaeta Linares Lugo Machado Madriz Márquez Materán Mijares Millán Moncada Montilla Narváez Oropeza Pacheco Padrón Parra Paredes Peraza Pérez Perozo Piña Pirela Querales Quintero Rangel Rincón Rondón Salcedo Sanoja Silva Sosa Suárez Tovar Urdaneta Uzcátegui Valera Villalobos Villegas Yépez Zambrano',
    home: 'Caracas|Maracay|Valencia|Barquisimeto|Maracaibo|Ciudad Bolívar|Maturín|San Felipe|Barinas|Cumaná|Acarigua|Guanare',
  },
  CAN: {
    first: 'Aidan Alexandre Antoine Benoît Bennett Braeden Brayden Brennan Bryce Carter Cédric Cody Colton Connor Derek Donovan Dylan Émile Étienne Ethan Evan Félix Gavin Graeme Guillaume Hayden Hugo Jérémy Jordan Keegan Kieran Lachlan Liam Logan Lucas Marc-André Mathieu Maxime Mitchell Nathan Nolan Olivier Owen Philippe Quinn Raphaël Reid Riley Rylan Ryley Samuel Sean Shane Simon Spencer Tanner Tristan Tyler William Xavier',
    last: 'Archambault Arsenault Beaulieu Belanger Bergeron Boudreau Bouchard Boychuk Brisebois Cameron Campbell Chisholm Comeau Cormier Côté Desjardins Doiron Doucette Dubois Fedoruk Fontaine Fortin Fraser Friesen Gagnon Gallant Gauthier Gillis Girard Giesbrecht Hébert Hrynkiw Kowalchuk Kozak Lachance Lapointe Lavoie Leblanc Lefebvre MacDonald MacIsaac MacKinnon MacLean MacLeod MacNeil Martel McPhee Melnyk Mercier Morin Morrison Nadeau Ouellette Paquette Pelletier Penner Petrenko Poirier Reimer Richard Rutherford Savoie Shewchuk Sinclair Sutherland Thibault Tremblay Unger Wiebe',
    home: 'Guelph, Ont.|Kitchener, Ont.|London, Ont.|Owen Sound, Ont.|Ottawa, Ont.|Toronto, Ont.|Hamilton, Ont.|Windsor, Ont.|Napanee, Ont.|Thunder Bay, Ont.|Saskatoon, Sask.|Regina, Sask.|Prince Albert, Sask.|Calgary, Alta.|Red Deer, Alta.|Edmonton, Alta.|Winnipeg, Man.|Halifax, N.S.|Sydney, N.S.|Moncton, N.B.|Charlottetown, P.E.I.|St. John\'s, N.L.|Quebec City, Que.|Victoria, B.C.|Surrey, B.C.|Vancouver, B.C.',
  },
  ARG: {
    first: 'Agustín Alan Alejo Axel Bautista Benjamín Bruno Brian Ciro Cristian Damián Emiliano Enzo Esteban Exequiel Facundo Federico Franco Gastón Gerónimo Gino Gonzalo Guido Huenu Ignacio Iván Joaquín Juan Cruz Juan Ignacio Juan Pablo Julián Lautaro Leandro Lucas Luciano Manuel Marcos Mateo Matías Mauro Maximiliano Nahuel Nicolás Pablo Ramiro Rodrigo Román Santiago Sebastián Teo Thiago Tobías Tomás Valentín',
    last: 'Aguirre Álvarez Arrieta Baigorria Barrionuevo Battistella Benítez Bianchi Bonelli Brizuela Bustamante Cabrera Cardozo Carrizo Casanova Colombo Conti Coronel Correa Costa Domínguez Escudero Farías Fernández Ferrari Ferreyra Galli Giménez Godoy Greco Gutiérrez Heredia Ibarra Ledesma Lombardi Luna Maidana Mansilla Marini Marino Medina Molina Monzón Moretti Morales Nieva Ojeda Olivera Oviedo Páez Paz Peralta Pereyra Ponce Quiroga Ríos Rivero Rizzo Romano Roldán Rossi Sartori Sosa Toledo Torres Vallejos Vera Villalba Vega Zanetti Zárate',
    home: 'Paraná|Santa Rosa|Bahía Blanca|Buenos Aires|Rosario|Córdoba|La Plata|Salta|Mendoza|Neuquén|San Juan|Santa Fe',
  },
  MEX: {
    first: 'Abraham Adán Alan Aldo Alejandro Alonso Arnulfo Arturo Brayan Carlos César Cristóbal Cuauhtémoc Daniel David Diego Edgar Édgar Eduardo Emmanuel Erick Ernesto Fermín Fernando Francisco Gael Gerardo Gilberto Guadalupe Guillermo Heriberto Hugo Humberto Iker Irving Isaac Israel Iván Javier Jesús Jorge José Kevin Leonardo Luis Marco Mario Mauricio Miguel Octavio Óscar Pablo Ramsés Raúl Ricardo Rodolfo Rogelio Saúl Sergio Ulises Uriel Víctor Yahir',
    last: 'Aguayo Alcaraz Amezcua Arellano Arredondo Ávalos Ávila Barragán Becerra Beltrán Bojórquez Camarena Cárdenas Carrillo Castañeda Cázares Ceballos Cervantes Cisneros Corona Covarrubias Cota Duarte Encinas Esparza Félix Fierro Galaviz Gallardo Gámez Gastélum Haro Hinojosa Huerta Ibarra Jáuregui Juárez Leyva Lizárraga Loera Lozano Madrigal Magaña Mendívil Meza Montaño Murillo Navarrete Ochoa Olvera Orozco Osuna Padilla Quezada Quiñones Rentería Robles Rubio Saavedra Salazar Sandoval Tapia Tirado Trejo Urías Valenzuela Verdugo Villaseñor Zamudio Zepeda Zúñiga',
    home: 'Ensenada|Tijuana|Mexicali|Hermosillo|Ciudad Obregón|Culiacán|Mazatlán|Chihuahua|Ciudad Juárez|Monterrey|Guadalajara|Puebla|Mexico City|La Paz|Torreón',
  },
  NZL: {
    first: 'Aidan Angus Ariki Ben Blair Brad Callum Cole Connor Daniel Dion Fletcher Hamish Hemi Hone Hoani Jackson Jarrod Jayden Josh Kahu Kauri Keanu Kingi Kurt Liam Logan Luke Mana Manaia Matiu Mikaere Nathan Ngarimu Niko Nikora Paora Patariki Pita Rangi Rawiri Reece Reuben Rhys Rico Riki Samson Shaun Tamati Tane Tawhiri Te Ariki Thomas Tipene Toby Wayne Wiremu Zane',
    last: 'Aperahama Bailey Baker Brown Clarke Davis Edwards Enoka Faleolo Fifita Fraser Gibson Hadfield Haami Hakaraia Harris Hāpuku Henare Hetaraka Hohepa Hughes Hunia Karaitiana Kereama Kingi Laloata Leota Makea Marino Matene McKenzie Mitchell Morgan Ngata Ngatai Nikora Nukunuku Paki Parata Patuwai Peka Pene Pere Potae Pomare Rangihuna Rapana Rawiri Reihana Robinson Rona Ropata Ruatapu Scott Shepherd Sione Tamihana Taufa Tauranga Tautari Te Kani Thompson Tipoki Tuhoro Tukaki Walker Waaka Wallace Watene Whaanga Wilson Wineera',
    home: 'Auckland|Wellington|Porirua|Lower Hutt|Christchurch|Hamilton|Rotorua|Napier|Hastings|Palmerston North|Invercargill|Nelson|Whanganui|Gisborne',
  },
  AUS: {
    first: 'Adam Angus Baxter Beau Bailey Blake Brayden Brodie Bryce Byron Callum Cooper Darcy Dean Declan Digby Flynn Fraser Harrison Hayden Hugh Jarrah Jarryd Jed Jett Jock Joel Jordan Kane Koby Lachlan Lewis Liam Lincoln Lochie Lucas Marshall Max Mitch Nash Nathan Nick Noah Oscar Patrick Reece Rhys Riley Rory Ryder Sam Scott Tate Toby Tom Travis Tyson Will Xavier Zac',
    last: 'Abbott Atkinson Barlow Bates Beattie Birch Bolger Bradshaw Brereton Burgess Carmody Chalmers Clayton Colless Crowe Cullen Dalby Dawes Doherty Dwyer Eastwood Fairweather Fitzgibbon Flanagan Gallop Gleeson Goodwin Hargreaves Harkness Heffernan Hollis Hogan Hutchings Jeffery Keating Kirkwood Langford Lawler Lockyer Lonergan Mahoney Maguire McAlister McGrath McInerney Moffat Nolan Norris Oakley Paterson Pickering Prescott Quigley Radford Redman Rigby Rutledge Sheehan Slattery Southwell Stapleton Tindall Tranter Tully Vickers Whitlock Wickham Winterbottom Wooldridge Yeates',
    home: 'Canberra|Sydney|Penrith|Newcastle|Wollongong|Brisbane|Gold Coast|Townsville|Melbourne|Geelong|Adelaide|Perth|Hobart|Darwin|Launceston',
  },
  CZE: {
    first: 'Adam Aleš Antonín Daniel David Dominik Filip František Hynek Jakub Jan Jaroslav Jindřich Jiří Josef Kamil Karel Kryštof Ladislav Lukáš Marek Martin Matěj Matouš Michal Mikuláš Miroslav Oldřich Ondřej Patrik Pavel Petr Radek Radim Richard Robin Roman Šimon Stanislav Štěpán Tadeáš Tomáš Vít Vladimír Vojtěch Zdeněk',
    last: 'Bartoš Bednář Beneš Bílek Blažek Bureš Čermák Černý Dolejš Doležal Dostál Dušek Dvořák Fiala Hájek Havlíček Hlaváč Holub Horák Hrubý Hruška Jelínek Kadlec Kolář Konečný Kopecký Kovář Král Kratochvíl Krejčí Kříž Kubát Kučera Lang Lukeš Machala Marek Mareš Mašek Matějka Moravec Musil Navrátil Němec Novák Novotný Pešek Pokorný Polák Pospíšil Procházka Růžička Ryba Říha Sedláček Šebesta Ševčík Šimek Štěpánek Šťastný Svoboda Sýkora Tichý Toman Urban Vacek Vaněk Vávra Veselý Vlček Zeman',
    home: 'Prague|Brno|Ostrava|Havlíčkův Brod|Most|Chomutov|Žďár nad Sázavou|Plzeň|Olomouc|Beroun|Kutná Hora',
  },
  DOM: {
    first: 'Alberto Amaury Anderson Ángel Aníbal Arismendy Bienvenido Brailyn Carlos Cristian Danilo Domingo Edwin Elvis Emilio Enmanuel Esmerlin Eury Fausto Félix Fernando Francis Franmil Geraldo Gregory Hanser Heriberto Jairo Jeurys Jhan Joan Joel Johan Jorge José Julio Junior Kelvin Leury Luis Manuel Melky Miguel Nelson Omar Pedro Rafael Ramón Raudy Reynaldo Robinson Starlin Teodoro Wander Wellington Willy Yamaico Yeison Yermín',
    last: 'Abreu Alcántara Almonte Aquino Batista Bautista Bello Brito Burgos Cabral Castillo Concepción Cordero Cuevas De Jesús De la Rosa De León Del Rosario Diloné Disla Encarnación Espinal Familia Feliz Ferreras Frías Furcal Germán Germosén Guillén Heredia Hilario Jáquez Jiménez Lantigua Liriano Lora Mañón Marte Mateo Matos Mejía Mercedes Minaya Montero Mota Núñez Ogando Pimentel Polanco Polonia Pujols Ramírez Reynoso Rijo Rosario Santana Segura Severino Soriano Suero Tatis Tavárez Tejada Tejeda Ureña Valdez Vásquez Ventura Vizcaíno',
    home: 'Santo Domingo|Santiago|San Pedro de Macorís|La Romana|La Vega|San Cristóbal|Baní|Puerto Plata|San Francisco de Macorís|Moca',
  },
  SGP: {
    first: 'Aaron Adam Aidil Akmal Alvin Amir Benjamin Bryan Caleb Clarence Cheng Wei Chee Keong Daryl Dylan Edwin Farhan Gabriel Hafiz Haziq Hong Wei Irfan Ivan Jared Jerome Jia Hao Jia Jun Jia Wei Joel Jonathan Jun Hao Jun Jie Jun Kai Jun Wei Justin Kai Jie Keith Kelvin Kenneth Marcus Nicholas Raj Ryan Samuel Shawn Syafiq Terence Timothy Vignesh Wei Jie Wei Ming Wen Hao Xavier Yi Jie Yong Sheng Zachary Zhi Hao Zhi Wei',
    last: 'Abdullah Ang Aw Chan Chang Cheong Chew Chia Chong Choo Chua Foo Goh Heng Ho Hoon Kang Khoo Koh Kwek Kumar Lam Lau Lee Leong Liew Lim Loh Loke Low Mak Menon Nair Neo Ng Ong Pang Peh Pillai Phua Poh Quek Rahman Seah Seow Sim Sng Soh Tan Tang Tay Teh Teo Tham Toh Wee Wong Yap Yeo Yong',
    home: 'Singapore',
  },
  COL: {
    first: 'Alexis Álvaro Andrés Andrés Felipe Brayan Camilo Carlos Mario Cristian Daniel Darío Deivid Diego Duván Edgar Edilson Édison Elkin Esteban Fabián Felipe Fredy Germán Giovanny Harold Hernán Hernando Jader Jaime Jair Jhon Jhon Jairo Jorge Iván Juan Camilo Juan David Juan Diego Juan Esteban Juan Sebastián Kevin Leandro León Luis Mauricio Miguel Ángel Nelson Óscar Orlando Ricardo Rubén Samir Santiago Sebastián Wílmar Yeferson Yesid',
    last: 'Agudelo Arango Arboleda Ardila Arrieta Barrera Bedoya Beltrán Berrío Betancur Botero Bustos Caicedo Cárdenas Cardona Castaño Cifuentes Cuadrado Cuesta Echeverri Escobar Forero Franco Gaviria Giraldo Gómez Gaitán Hincapié Hoyos Hurtado Jaramillo Lozano Londoño Marulanda Mejía Mina Mosquera Murillo Muñoz Ocampo Ortiz Osorio Ospina Palacios Pardo Parra Patiño Pineda Piedrahíta Posada Quintana Quiñones Restrepo Rendón Rincón Rivas Rojas Salazar Sánchez Sepúlveda Tobón Uribe Valencia Vargas Vélez Villa Zapata Zuluaga',
    home: 'Barranquilla|Cartagena|Bogotá|Medellín|Cali|Montería|Sincelejo|Bucaramanga|Villavicencio|Pereira',
  },
  GUA: {
    first: 'Alejandro Allan Álvaro Bryan Byron Carlos Cristian Danilo Denilson Derick Dilan Edson Edwin Elder Elmer Erick Esvin Fredy Gerson Gustavo Héctor Henry Hugo Jefferson Jeison Jorge José Josué Juan Carlos Julio Kenneth Kevin Luis Pedro Marlon Marvin Milton Moisés Nery Óscar Osman Otto Pablo Pedro Rigoberto Rolando Rudy Selvin Sergio Steven Walter Werner Wilson Yeltsin',
    last: 'Ajanel Ajú Alvarado Arana Arriaza Asturias Barillas Batz Boteo Cabrera Cac Cajas Caal Castellanos Catalán Chacón Chávez Chinchilla Choc Chub Cifuentes Coc Contreras Cuc De León Del Cid Escobar Estrada Figueroa Fuentes Galindo García Girón Godínez Gramajo Guerra Herrera Hernández Ixcoy Juárez Lemus López Maldonado Marroquín Mazariegos Méndez Mérida Monterroso Morales Monzón Ordóñez Orellana Paredes Pineda Pocasangre Quiñónez Ramírez Recinos Reyes Samayoa Sandoval Sicán Solares Tzoc Tuc Velásquez Xicay Xol Yax',
    home: 'Guatemala City|Quetzaltenango|Escuintla|Mazatenango|Antigua|Cobán|Huehuetenango|Zacapa|Chiquimula',
  },
  DEN: {
    first: 'Albert Alexander Anders Andreas Anton Asger August Bertram Bjarke Casper Christian Christoffer Emil Esben Frederik Gustav Hans Henrik Holger Jacob Jakob Jens Jeppe Jesper Johan Jonas Kasper Kristian Lars Lasse Laurits Mads Magnus Malthe Marius Mathias Mikkel Morten Nikolaj Niels Oliver Oskar Peter Philip Rasmus Rune Sebastian Simon Søren Steffen Tobias Troels Valdemar Victor Villads',
    last: 'Andersen Bach Bak Berg Bertelsen Bjerre Brandt Bruun Carlsen Christensen Christiansen Clausen Dahl Dam Danielsen Eriksen Frandsen Friis Gregersen Hald Hansen Henriksen Hermansen Holm Iversen Jacobsen Jensen Jepsen Jespersen Johansen Jørgensen Juhl Karlsen Kjær Kjeldsen Knudsen Kofoed Kristensen Lassen Lauridsen Laursen Lund Madsen Mikkelsen Møller Mortensen Nielsen Nissen Nygaard Olesen Pedersen Petersen Poulsen Rasmussen Ravn Schmidt Simonsen Skov Sørensen Svendsen Thomsen Thorsen Toft Vestergaard Winther',
    home: 'Copenhagen|Hørsholm|Stenløse|Aarhus|Odense|Aalborg|Roskilde|Hillerød|Gladsaxe',
  },
  JPN: {
    first: 'Aoi Daichi Daiki Daisuke Eita Haruki Haruto Hayato Hinata Hiroki Hiroto Itsuki Kaito Kazuki Kazuya Keita Kenji Kenta Kohei Kosei Kota Makoto Masato Minato Naoki Naoya Ren Riku Ryo Ryota Ryusei Satoshi Shohei Shota Sora Sosuke Taichi Taiga Takashi Takumi Tatsuya Tomoya Tsubasa Yamato Yuki Yuma Yusuke Yuta Yuto',
    last: 'Abe Aoki Arai Endo Fujii Fujita Fukuda Goto Hara Hasegawa Hashimoto Hayashi Hirano Honda Ikeda Imai Inoue Ishida Ishii Ishikawa Ito Iwasaki Kaneko Kato Kikuchi Kimura Kobayashi Kondo Kudo Maeda Maruyama Matsuda Matsui Matsumoto Miura Miyazaki Mori Murakami Murata Nakagawa Nakajima Nakamura Nakano Nishimura Noguchi Nomura Ogawa Okada Okamoto Ono Ota Saito Sakai Sakamoto Sasaki Shibata Shimizu Sugiyama Takada Takagi Takahashi Takeuchi Tamura Tanaka Uchida Ueda Ueno Wada Watanabe Yamada Yamaguchi Yamamoto Yamashita Yokoyama Yoshida',
    home: 'Tokyo|Osaka|Nagoya|Yokohama|Fukuoka|Hiroshima|Okayama|Takasaki|Kochi|Saitama',
  },
};
// Two-part names are kept together.
const JOIN = ['Juan Cruz', 'Juan Ignacio', 'Juan Pablo', 'Te Ariki', 'Te Kani', 'De Jesús', 'De la Rosa', 'De León', 'Del Rosario', 'Del Cid', 'Cheng Wei', 'Chee Keong', 'Hong Wei', 'Jia Hao', 'Jia Jun', 'Jia Wei', 'Jun Hao', 'Jun Jie', 'Jun Kai', 'Jun Wei', 'Kai Jie', 'Wei Jie', 'Wei Ming', 'Wen Hao', 'Yi Jie', 'Yong Sheng', 'Zhi Hao', 'Zhi Wei', 'Andrés Felipe', 'Carlos Mario', 'Jhon Jairo', 'Jorge Iván', 'Juan Camilo', 'Juan David', 'Juan Diego', 'Juan Esteban', 'Juan Sebastián', 'Miguel Ángel', 'Juan Carlos', 'Luis Pedro'];
const split = s => { for (const j of JOIN) s = s.replace(new RegExp(`(^| )${j}(?= |$)`, 'g'), `$1${j.replace(/ /g, '_')}`); return [...new Set(s.split(' '))].map(x => x.replace(/_/g, ' ')); };
export const WORLD = Object.fromEntries(Object.entries(N).map(([k, c]) => [k, { first: split(c.first), last: split(c.last), home: c.home.split('|') }]));

export function worldName(r, country, taken = new Set()) {
  const { first, last } = WORLD[country];
  for (let i = 0; ; i++) {
    const n = `${first[Math.floor(r() * first.length)]} ${last[Math.floor(r() * last.length)]}`;
    if (!taken.has(n) || i > 5000) { taken.add(n); return n; }
  }
}
export function worldHome(r, country, name) { const l = WORLD[country].home, c = l[Math.floor(r() * l.length)]; return country === 'CAN' ? `${c}, Canada` : c === name ? c : `${c}, ${name}`; }
