# Gera tests/fixtures/caderno_ficticio.pdf: caderno de esquadrias com dados INVENTADOS (códigos XX, raios 96 a 98),
# nos mesmos formatos do caderno real: tabelas lado a lado, tabelas empilhadas, totais do raio e páginas de detalhe.
# Rodar: python3 tests/gerar_caderno_ficticio.py   (precisa do reportlab)
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
import os
saida = os.path.join(os.path.dirname(__file__), 'fixtures', 'caderno_ficticio.pdf')
c = canvas.Canvas(saida, pagesize=landscape(A4))
W, H = landscape(A4)
def linha(x, y, cel, passo=(0, 48, 40, 40, 34, 60, 40, 40)):
    for i, t in enumerate(cel):
        c.drawString(x + sum(passo[:i + 1]), y, str(t))
def tit(t, x=60, y=None): c.setFont('Helvetica-Bold', 11); c.drawString(x, y, t); c.setFont('Helvetica', 8)

# 1) detalhes (código grande no carimbo + DESCRIÇÃO); a PF110-d tem uma 2ª página (código pequeno = continuação)
for cod, desc in [('PF110-d', 'PORTA METÁLICA DE ABRIR (DIREITA)'), ('JF201', 'JANELA FIXA COM GRADE JF201'), ('GF040', 'GRADE FIXA DO SOLÁRIO'), ('PF120-e1', 'PORTA METÁLICA CHAPA DUPLA')]:
    c.setFont('Helvetica', 8); c.drawString(60, 520, 'DETALHAMENTO DE ESQUADRIAS'); c.drawString(400, 60, 'DESCRIÇÃO: ' + desc)
    c.setFont('Helvetica-Bold', 18); c.drawString(700, 60, cod); c.showPage()
    if cod == 'PF110-d':
        c.setFont('Helvetica', 8); c.drawString(60, 520, 'DETALHE DOBRADIÇA'); c.drawString(400, 60, 'DESCRIÇÃO: ' + desc); c.drawString(700, 60, cod); c.showPage()

# 2) totais do raio 98
c.setFont('Helvetica', 9); c.drawString(300, 560, 'RAIO 98 - BLOCO EXEMPLO')
tit('2.1 - Tabela de Portas de Aço', 60, 520)
c.drawString(60, 500, 'FÁBRICA'); linha(60, 485, ['PF110-d', 3, 90, 220, 10, 0, '5,94', '0,00']); linha(60, 475, ['PF120-e1', 1, 100, 220, 10, 0, '2,20', '0,00'])
c.drawString(60, 465, 'OBRA'); linha(60, 450, ['PG330-e', 1, 190, 270, '', 0, '5,13', '0,00'])
tit('2.2 - Tabela de Janelas de Aço', 60, 400)
c.drawString(60, 380, 'FÁBRICA'); linha(60, 365, ['JF201', 3, 200, 60, 10, '3,60', '0,00'])
c.drawString(60, 345, 'OBRA'); linha(60, 330, ['GF040', 3, 100, 100, 12, '3,00', '0,00'])
c.showPage()

# 3) por módulo, lado a lado: janelas à esquerda, portas à direita (o 1º grupo das portas não tem módulo = do raio)
c.setFont('Helvetica', 9); c.drawString(300, 560, 'RAIO 98 - BLOCO EXEMPLO')
tit('2.4 - Tabela de Janelas de Aço por Módulo', 60, 530); tit('2.3 - Tabela de Portas de Aço por Módulo', 450, 530)
c.setFont('Helvetica', 8)
y = 500
for mod, q in [('XX-1-01', 2), ('XX-1-02', 1)]:
    c.drawString(52, y, mod); y -= 12; linha(60, y, ['JF201', q, 200, 60, 10, 'FÁBRICA', '2,40']); y -= 12; c.drawString(300, y, '2,40'); y -= 14
y = 500
linha(450, y, ['PG330-e', 1, 190, 270, 0, 'OBRA', '5,13']); y -= 12; c.drawString(700, y, '5,13'); y -= 14
for mod, q in [('XX-1-01', 1), ('XX-1-02', 2)]:
    c.drawString(442, y, mod); y -= 12; linha(450, y, ['PF110-d', q, 90, 220, 10, 0, 'FÁBRICA', '1,98']); y -= 12
    if mod == 'XX-1-02': linha(450, y, ['PF120-e1', 1, 100, 220, 10, 0, 'FÁBRICA', '2,20']); y -= 12
    c.drawString(700, y, '1,98'); y -= 14
c.showPage()

# 4) por módulo, empilhadas e sem código de módulo (tudo é do raio); o raio vale para 97 e 96
c.setFont('Helvetica', 9); c.drawString(300, 560, 'RAIO 97 e 96 - OFICINA EXEMPLO')
tit('2.3 - Tabela de Portas de Aço por Módulo', 60, 520); c.setFont('Helvetica', 8)
linha(60, 500, ['PF110-d', 2, 90, 220, 12, 0, 'OBRA', '4,40'])
tit('2.4 - Tabela de Janelas de Aço por Módulo', 60, 400); c.setFont('Helvetica', 8)
linha(60, 380, ['GF040', 16, 100, 100, 12, 'OBRA', '16,00'])
c.showPage()
c.save()
print('gerado', saida)
