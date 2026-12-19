// Copy complete 4:4:4 DCT blocks without recompressing the rest of the atlas.
// Build with cc -O2 blocks.c -o blocks -ljpeg. Invoked by encode.cjs.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <jpeglib.h>
#define CHECK(ok) do { if (!(ok)) { fprintf(stderr, "Invalid atlas: %s\n", #ok); exit(1); } } while (0)

int main(int argc, char **argv) {
    CHECK(argc == 5);
    struct jpeg_decompress_struct src[2];
    struct jpeg_error_mgr errors[3];
    jvirt_barray_ptr *arrays[2];
    FILE *in[2];
    unsigned int side = (unsigned int)atoi(argv[4]);
    CHECK(side > 0 && side <= 2048);
    unsigned char *mask = malloc(side * side);
    CHECK(mask && fread(mask, 1, side * side, stdin) == side * side);
    for (int k=0;k<2;k++) {
        in[k]=fopen(argv[k+1],"rb");
        CHECK(in[k]);
        src[k].err=jpeg_std_error(&errors[k]);
        jpeg_create_decompress(&src[k]);
        jpeg_stdio_src(&src[k],in[k]);
        CHECK(jpeg_read_header(&src[k], TRUE) == JPEG_HEADER_OK);
        CHECK(src[k].image_width==8*side && src[k].image_height==8*side && src[k].num_components==3);
        for(int c=0;c<3;c++){
            jpeg_component_info *info=&src[k].comp_info[c];
            CHECK(info->h_samp_factor==1 && info->v_samp_factor==1);
            if(k){
                int q=info->quant_tbl_no;
                CHECK(q==src[0].comp_info[c].quant_tbl_no);
                CHECK(src[0].quant_tbl_ptrs[q] && src[1].quant_tbl_ptrs[q]);
                CHECK(!memcmp(src[0].quant_tbl_ptrs[q]->quantval,src[1].quant_tbl_ptrs[q]->quantval,64*sizeof(UINT16)));
            }
        }
        arrays[k]=jpeg_read_coefficients(&src[k]);
        CHECK(arrays[k]);
    }
    for(int c=0;c<3;c++)for(unsigned int y=0;y<side;y++){
        JBLOCKROW row[2];
        for(int k=0;k<2;k++)
            row[k]=src[k].mem->access_virt_barray((j_common_ptr)&src[k],arrays[k][c],y,1,k==0)[0];
        for(unsigned int x=0;x<side;x++)if(mask[y*side+x])
            memcpy(row[0][x],row[1][x],sizeof(JBLOCK));
    }
    struct jpeg_compress_struct dst;
    dst.err=jpeg_std_error(&errors[2]);
    jpeg_create_compress(&dst);
    FILE *out=fopen(argv[3],"wb");
    CHECK(out);
    jpeg_stdio_dest(&dst,out);
    jpeg_copy_critical_parameters(&src[0],&dst);
    jpeg_simple_progression(&dst);
    jpeg_write_coefficients(&dst,arrays[0]);
    jpeg_finish_compress(&dst);
    jpeg_destroy_compress(&dst);
    fclose(out);
    for(int k=0;k<2;k++){
        jpeg_finish_decompress(&src[k]);
        jpeg_destroy_decompress(&src[k]);
        fclose(in[k]);
    }
    free(mask);
    return 0;
}
