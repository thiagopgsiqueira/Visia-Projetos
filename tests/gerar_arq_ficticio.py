# Gera tests/fixtures/arq_ficticio/XXX_ARQ_PF_XX-1-01_R02.pdf (e uma revisão velha R01): planta de acabamentos INVENTADA,
# no mesmo arranjo da real: nomes de ambiente na fonte do cabeçalho "LEGENDA DE PAREDES", nota de várias linhas na mesma fonte,
# nota longa de uma linha, escala, carimbo abaixo da legenda e um rótulo em outra fonte.
# Rodar: python3 tests/gerar_arq_ficticio.py   (precisa do reportlab)
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
import os
pasta = os.path.join(os.path.dirname(__file__), 'fixtures', 'arq_ficticio')
os.makedirs(pasta, exist_ok=True)
W, H = landscape(A4)
F = 7.8
def gerar(nome, nomes_ambiente):
    c = canvas.Canvas(os.path.join(pasta, nome), pagesize=landscape(A4))
    c.setFont('Helvetica', 9.6); c.drawString(60, 520, 'XX-1-01 VISTA 3D 01'); c.showPage()          # página 1: só vistas, sem legenda
    c.setFont('Helvetica', F)
    for x, y, t in nomes_ambiente: c.drawString(x, y, t)                                                # ambientes (linha isolada)
    for i, t in enumerate(['APLICAÇÃO DE', 'TINTA ACRÍLICA', 'COR BRANCA']): c.drawString(70, 480 - i * 9.3, t)   # nota empilhada
    c.drawString(500, 300, 'INSTALAÇÃO DE CORRIMÃO EM OBRA')                                            # nota longa de uma linha
    c.drawString(200, 250, '1 : 25')                                                                     # escala
    c.drawString(220, 190, 'PISO'); c.drawString(450, 190, 'PAREDE'); c.drawString(600, 190, 'TETO'); c.drawString(680, 190, 'LEGENDA DE PAREDES')
    c.drawString(600, 50, 'OBRA FICTÍCIA - XX')                                                          # carimbo (abaixo da legenda)
    c.setFont('Helvetica', 6.7); c.drawString(560, 420, 'OBSERVAR NIVEL')                                         # outra fonte: fica fora
    c.showPage(); c.save()
gerar('XXX_ARQ_PF_XX-1-01_R02.pdf', [(300, 400, 'SALA DE TESTE'), (150, 330, 'BOX'), (400, 330, 'BOX'), (650, 380, 'CIRCULAÇÃO')])
gerar('XXX_ARQ_PF_XX-1-01_R01.pdf', [(300, 400, 'NOME ANTIGO')])
